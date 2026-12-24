create role anon; create role authenticated; create schema nse; create table nse.operadores(usuario uuid primary key); create table nse.vuelos (
id uuid not null default gen_random_uuid(),
titular uuid,
invitados uuid[] not null default '{}'::uuid[],
vence timestamp with time zone not null default (now() + '48:00:00'::interval),
codigo bytea,
limite_qr timestamp with time zone,
lista jsonb not null,
horas bigint[] not null,
versiones integer[] not null,
revision integer not null default 0,
control bytea,
equipos bytea[] not null default '{}'::bytea[],
constraint vuelos_codigo_key UNIQUE (codigo),
constraint vuelos_pkey PRIMARY KEY (id),
constraint vuelos_titular_fkey FOREIGN KEY (titular) REFERENCES nse.operadores(usuario) ON DELETE CASCADE,
constraint vuelos_titular_key UNIQUE (titular)
);
alter table nse.vuelos enable row level security;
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
    update nse.vuelos set codigo = null, limite_qr = null,
      equipos = array_append(equipos,huella)
      where codigo = sha256(convert_to(datos->>'codigo','UTF8'))
        and control is not null and cardinality(equipos) < 16
        and limite_qr > now() and vence > now()
      returning * into v;
    if not found then return '{"error":"invitacion"}'; end if;
  else
    if accion in ('leer','abrir') then
      select * into v from nse.vuelos where id = (datos->>'id')::uuid
        and control is not null and vence > now()
        and (control = huella or huella = any(equipos));
    else
      select * into v from nse.vuelos where id = (datos->>'id')::uuid
        and control is not null and vence > now()
        and (control = huella or huella = any(equipos)) for update;
    end if;
    if not found then return '{"error":"terminado"}'; end if;
    if accion in ('invitar','cerrar') and huella is distinct from v.control then
      return '{"error":"permiso"}';
    end if;
    if accion = 'invitar' then
      if cardinality(v.equipos) >= 16 then return '{"error":"limite"}'; end if;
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
      'vence',v.vence, 'lista',v.lista);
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
CREATE OR REPLACE FUNCTION public.nse_vuelo(accion text, datos jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select nse.operar(accion,datos) $function$
;
grant usage on schema nse to anon,authenticated; grant execute on function nse.operar(text,jsonb),public.nse_vuelo(text,jsonb) to anon,authenticated; revoke all on nse.vuelos from public,anon,authenticated;
