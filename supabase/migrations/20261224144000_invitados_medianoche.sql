-- Compatible con la API nse_vuelo ya instalada (migración 20261224030006).
-- Aplicar una sola vez ANTES del cliente. No cambia el plazo del vuelo/titular.
begin;
lock table nse.vuelos in share row exclusive mode;
create table nse.pases_invitados (
  vuelo_id uuid not null references nse.vuelos(id) on delete cascade,
  huella bytea not null,
  hasta timestamptz not null,
  primary key (vuelo_id, huella)
);
alter table nse.pases_invitados enable row level security;
revoke all on nse.pases_invitados from public, anon, authenticated;

create function nse.limite_invitado(instante timestamptz, vence_vuelo timestamptz)
returns timestamptz language sql stable strict set search_path = '' as $$
  select least(vence_vuelo, ((((instante at time zone 'America/Bogota')::date + 1)::timestamp)
    at time zone 'America/Bogota'))
$$;
revoke all on function nse.limite_invitado(timestamptz,timestamptz) from public, anon, authenticated;

-- No existía una fecha de escaneo por pase. Para no expulsar a operadores
-- en mitad de un vuelo, los pases anteriores siguen hasta la medianoche
-- de la transición o el vencimiento previo del vuelo, lo que ocurra primero.
insert into nse.pases_invitados(vuelo_id,huella,hasta)
select distinct v.id, h, nse.limite_invitado(statement_timestamp(),v.vence)
from nse.vuelos v cross join lateral unnest(v.equipos) as u(h)
where v.vence > statement_timestamp() and h is not null;

CREATE OR REPLACE FUNCTION nse.operar(accion text, datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v nse.vuelos;
  lista jsonb;
  tiempos bigint[];
  secreto text;
  pase text;
  huella bytea;
  hasta_invitado timestamptz;
  fila int;
  destino bigint;
  conflicto boolean := false;
  respuesta jsonb;
begin
  if accion in ('crear','unir') then
    -- El servidor emite un pase independiente del QR y del identificador.
    pase := gen_random_uuid()::text || gen_random_uuid()::text;
  elsif accion in ('abrir','leer','invitar','marcar','cerrar') then
    pase := datos->>'pase';
    if pase is null or length(pase) <> 72 or (datos->>'id') is null then
      return '{"error":"terminado"}';
    end if;
  else
    return '{"error":"accion"}';
  end if;
  huella := sha256(convert_to(pase,'UTF8'));

  if accion = 'crear' then
    lista := datos->'lista';
    if jsonb_typeof(lista->'pax') is distinct from 'array'
       or jsonb_array_length(lista->'pax') not between 1 and 1000
       or octet_length(lista::text) > 262144 then
      return '{"error":"lista"}';
    end if;
    select array_agg((p->>'hora')::bigint order by i) into tiempos
    from jsonb_array_elements(lista->'pax') with ordinality as t(p,i);
    if array_position(tiempos,null) is not null or 0 > any(tiempos)
       or 8640000000000000 < any(tiempos) then
      return '{"error":"lista"}';
    end if;
    -- Acotar el almacenamiento del servicio público incluso con altas simultáneas.
    perform pg_advisory_xact_lock(90700412);
    if (select count(*) from nse.vuelos) >= 100 then
      return '{"error":"limite"}';
    end if;
    insert into nse.vuelos(control,lista,horas,versiones)
      values (huella,lista,tiempos,array_fill(0,array[cardinality(tiempos)]))
      returning * into v;
  elsif accion = 'unir' then
    -- La misma fila serializa aceptar QR, revocación y mutaciones del titular.
    select * into v from nse.vuelos where codigo = sha256(convert_to(datos->>'codigo','UTF8'))
      and control is not null and limite_qr > clock_timestamp() and vence > clock_timestamp()
      for update;
    if not found or v.limite_qr <= clock_timestamp() or v.vence <= clock_timestamp() then
      return '{"error":"invitacion"}';
    end if;
    delete from nse.pases_invitados where vuelo_id=v.id and hasta <= clock_timestamp();
    if (select count(*) from nse.pases_invitados where vuelo_id=v.id) >= 16 then
      return '{"error":"limite"}';
    end if;
    hasta_invitado := nse.limite_invitado(clock_timestamp(),v.vence);
    insert into nse.pases_invitados(vuelo_id,huella,hasta)
      values (v.id,huella,hasta_invitado);
    update nse.vuelos set codigo=null, limite_qr=null where id=v.id returning * into v;
  else
    if accion in ('leer','abrir') then
      select * into v from nse.vuelos where id = (datos->>'id')::uuid
        and control is not null and vence > now()
        and (control = huella or exists (select 1 from nse.pases_invitados pi
          where pi.vuelo_id=nse.vuelos.id and pi.huella=sha256(convert_to(pase,'UTF8')) and pi.hasta>clock_timestamp()));
    else
      select * into v from nse.vuelos where id = (datos->>'id')::uuid
        and control is not null and vence > now()
        and (control = huella or exists (select 1 from nse.pases_invitados pi
          where pi.vuelo_id=nse.vuelos.id and pi.huella=sha256(convert_to(pase,'UTF8')) and pi.hasta>clock_timestamp())) for update;
    end if;
    if not found then return '{"error":"terminado"}'; end if;
    if v.control is distinct from huella then
      select pi.hasta into hasta_invitado from nse.pases_invitados pi
        where pi.vuelo_id=v.id and pi.huella=sha256(convert_to(pase,'UTF8')) and pi.hasta>clock_timestamp();
      if not found then return '{"error":"terminado"}'; end if;
    end if;
    if accion in ('invitar','cerrar') and huella is distinct from v.control then
      return '{"error":"permiso"}';
    end if;
    if accion = 'invitar' then
      if (select count(*) from nse.pases_invitados where vuelo_id=v.id and hasta>clock_timestamp()) >= 16 then return '{"error":"limite"}'; end if;
      secreto := gen_random_uuid()::text || gen_random_uuid()::text;
      update nse.vuelos set codigo = sha256(convert_to(secreto,'UTF8')),
        limite_qr = least(vence, now() + interval '5 minutes')
        where id = v.id returning * into v;
      return jsonb_build_object('codigo', secreto, 'hasta', v.limite_qr);
    elsif accion = 'cerrar' then
      if v.revision is distinct from (datos->>'revision')::int then
        return '{"error":"cambio"}';
      end if;
      delete from nse.vuelos where id = v.id;
      return '{"cerrado":true}';
    elsif accion = 'marcar' then
      fila := (datos->>'indice')::int + 1;
      destino := (datos->>'hora')::bigint;
      if fila is null or fila not between 1 and cardinality(v.horas)
        or destino is null or destino not between 0 and 8640000000000000 then
        return '{"error":"marca"}';
      end if;
      if (v.horas[fila] > 0) <> (destino > 0) then
        if v.versiones[fila] is distinct from (datos->>'version')::int then
          conflicto := true;
        else
          update nse.vuelos set horas[fila] = destino,
            versiones[fila] = versiones[fila] + 1, revision = revision + 1
            where id = v.id returning * into v;
        end if;
      end if;
    end if;
  end if;
  respuesta := jsonb_build_object('revision', v.revision, 'conflicto', conflicto,
    'qr', coalesce(v.limite_qr > now(),false));
  if accion in ('crear','unir','abrir') then
    respuesta := respuesta || jsonb_build_object('id',v.id, 'titular',v.control = huella,
      'vence',coalesce(hasta_invitado,v.vence), 'acceso_hasta',hasta_invitado, 'lista',v.lista);
  end if;
  if accion in ('crear','unir') then
    respuesta := respuesta || jsonb_build_object('pase',pase);
  end if;
  if accion <> 'leer' or v.revision is distinct from (datos->>'revision')::int then
    respuesta := respuesta || jsonb_build_object('horas',v.horas,'versiones',v.versiones);
  end if;
  return respuesta;
end;
$function$
;
commit;
