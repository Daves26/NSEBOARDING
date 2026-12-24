-- Aplicar después de invitados_medianoche. Mantiene vuelos, pases, QR y vencimientos.
begin;
alter table nse.vuelos
  add column edicion integer not null default 0,
  add column ids uuid[] not null default '{}',
  add column bajas jsonb not null default '[]';

-- La primera edición conserva el orden que conocen los clientes anteriores.
update nse.vuelos v set ids = array(
  select gen_random_uuid() from generate_series(1,cardinality(v.horas))
);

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
  origen text;
  nuevos_ids uuid[];
  nuevas_versiones int[];
  retirados jsonb;
  archivo jsonb;
  retirada boolean := false;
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
  elsif accion in ('abrir','leer','invitar','marcar','cerrar','actualizar') then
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
    insert into nse.vuelos(control,lista,horas,versiones,ids)
      values (huella,lista,tiempos,array_fill(0,array[cardinality(tiempos)]),
        array(select gen_random_uuid() from generate_series(1,cardinality(tiempos))))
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
    if accion in ('invitar','cerrar','actualizar') and huella is distinct from v.control then
      return '{"error":"permiso"}';
    end if;
    if v.edicion > 0 and accion in ('leer','marcar') and datos->>'edicion' is null then
      return '{"error":"cliente"}';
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
    elsif accion = 'actualizar' then
      -- El mismo bloqueo de fila serializa actualizar, marcar, invitar y cerrar.
      -- Las marcas de otras personas pueden seguir entrando durante la revisión.
      if v.edicion is distinct from (datos->>'edicion')::int then
        return '{"error":"cambio"}';
      end if;
      lista := datos->'lista';
      origen := coalesce(v.lista->>'origen',left(v.lista->'pax'->0->>'ruta',3));
      if jsonb_typeof(lista->'pax') is distinct from 'array'
        or jsonb_typeof(lista->'avisos') is distinct from 'array'
        or octet_length(lista::text) > 262144
        or lista->'valida' is distinct from 'true'::jsonb
        or lista->'ilegibles' is distinct from '0'::jsonb
        or coalesce(lista->>'fechaISO','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or lista->>'fechaISO' is distinct from v.lista->>'fechaISO'
        or lista->>'vuelo' is distinct from v.lista->>'vuelo'
        or lista->>'aerolinea' is distinct from v.lista->>'aerolinea'
        or coalesce(origen,'') !~ '^[A-Z]{3}$'
        or lista->>'origen' is distinct from origen
        or jsonb_typeof(lista->'fecha') is distinct from 'string'
        or jsonb_typeof(lista->'vuelo') is distinct from 'string'
        or jsonb_typeof(lista->'aerolinea') is distinct from 'string' then
        return '{"error":"lista"}';
      end if;
      if jsonb_array_length(lista->'pax') > 1000
        or lista->'paxs' is distinct from to_jsonb(jsonb_array_length(lista->'pax'))
        or exists (select 1 from jsonb_array_elements(lista->'avisos') a where jsonb_typeof(a) <> 'string')
        or exists (
          select 1 from jsonb_array_elements(lista->'pax') p
          where jsonb_typeof(p->'n') is distinct from 'number'
            or p->>'n' !~ '^[1-9][0-9]{0,2}$'
            or coalesce(p->>'ruta','') !~ ('^'||origen||'-[A-Z]{3}$')
            or coalesce(p->>'reserva','') !~ '^[A-Z0-9]{5,6}$'
            or coalesce(p->>'nombre','') !~ '^[^/]+/[^/]*$'
            or coalesce(p->>'clase','') !~ '^[A-Z]$'
            or jsonb_typeof(p->'silla') is distinct from 'string'
            or jsonb_typeof(p->'nota') is distinct from 'string'
            or jsonb_typeof(p->'web') is distinct from 'boolean'
            or p->'hora' is distinct from '0'::jsonb
        )
        or exists (select 1 from jsonb_array_elements(lista->'pax') p group by p->>'n' having count(*) > 1)
        or exists (select 1 from jsonb_array_elements(v.lista->'pax') p group by p->>'n' having count(*) > 1)
      then return '{"error":"lista"}'; end if;

      -- Una aceptación conserva su identidad por ORD, reserva, nombre y trayecto.
      -- Un nuevo ORD tras otro check-in nunca hereda una marca automáticamente.
      select array_agg(coalesce(v.ids[a.i],gen_random_uuid()) order by b.j),
             array_agg(coalesce(v.horas[a.i],0) order by b.j),
             array_agg(coalesce(v.versiones[a.i],0) order by b.j)
        into nuevos_ids, tiempos, nuevas_versiones
        from jsonb_array_elements(lista->'pax') with ordinality b(p,j)
        left join jsonb_array_elements(v.lista->'pax') with ordinality a(p,i)
          on a.p->'n' = b.p->'n' and a.p->>'reserva' = b.p->>'reserva'
          and a.p->>'nombre' = b.p->>'nombre' and a.p->>'ruta' = b.p->>'ruta';

      -- Un PLC explícito con PAXS 0 mantiene abierta la sesión del vuelo.
      nuevos_ids := coalesce(nuevos_ids,'{}');
      tiempos := coalesce(tiempos,'{}');
      nuevas_versiones := coalesce(nuevas_versiones,'{}');
      select coalesce(jsonb_agg(v.ids[i] order by i),'[]'::jsonb),
             coalesce(jsonb_agg(p || jsonb_build_object('hora',v.horas[i]) order by i),'[]'::jsonb)
        into retirados, archivo
        from jsonb_array_elements(v.lista->'pax') with ordinality a(p,i)
        where v.horas[i] > 0 and not (v.ids[i] = any(nuevos_ids));
      if retirados is distinct from datos->'confirmadas' then return '{"error":"cambio"}'; end if;
      if octet_length((v.bajas || archivo)::text) > 262144 then return '{"error":"limite"}'; end if;
      update nse.vuelos set lista = datos->'lista', horas = tiempos, versiones = nuevas_versiones,
        ids = nuevos_ids, bajas = bajas || archivo, edicion = edicion + 1, revision = revision + 1
        where id = v.id returning * into v;
    elsif accion = 'marcar' then
      -- Una operación sin UUID solo es válida antes de la primera actualización.
      if datos->>'aceptacion' is not null then
        fila := array_position(v.ids,(datos->>'aceptacion')::uuid);
      elsif v.edicion = 0 then
        fila := (datos->>'indice')::int + 1;
      end if;
      destino := (datos->>'hora')::bigint;
      if destino is null or destino not between 0 and 8640000000000000 then
        return '{"error":"marca"}';
      end if;
      if fila is null or fila not between 1 and cardinality(v.horas) then
        retirada := true;
        conflicto := true;
      elsif (v.horas[fila] > 0) <> (destino > 0) then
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
  respuesta := jsonb_build_object('revision',v.revision,'edicion',v.edicion,
    'conflicto',conflicto,'retirada',retirada,
    'qr', coalesce(v.limite_qr > now(),false));
  if accion in ('crear','unir','abrir','actualizar')
     or v.edicion is distinct from coalesce((datos->>'edicion')::int,0) then
    respuesta := respuesta || jsonb_build_object('ids',v.ids);
    if v.control = huella then respuesta := respuesta || jsonb_build_object('bajas',v.bajas); end if;
    respuesta := respuesta || jsonb_build_object('id',v.id, 'titular',v.control = huella,
      'vence',coalesce(hasta_invitado,v.vence), 'acceso_hasta',hasta_invitado, 'lista',v.lista);
  end if;
  if accion in ('crear','unir') then
    respuesta := respuesta || jsonb_build_object('pase',pase);
  end if;
  if accion <> 'leer' or respuesta ? 'lista' or v.revision is distinct from (datos->>'revision')::int then
    respuesta := respuesta || jsonb_build_object('horas',v.horas,'versiones',v.versiones);
  end if;
  return respuesta;
end;
$function$
;
commit;
