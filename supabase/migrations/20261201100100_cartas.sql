-- CARTAS / MENÚS: cartas imprimibles (A3) que se editan desde Planix. Cada carta
-- guarda su contenido como un documento (categorías, productos, precios, logos,
-- ajustes) y cada guardado deja una versión para poder recuperarla.
-- No toca ningún otro módulo.

create table if not exists public.cartas (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null check (length(trim(nombre)) > 0),
  evento_id       uuid references public.eventos (id) on delete set null,
  fecha           date,
  documento       jsonb not null,
  origen_id       uuid references public.cartas (id) on delete set null,
  clave_envio     uuid unique,
  creado_por      uuid references public.perfiles (id) default auth.uid(),
  creado_en       timestamptz not null default now(),
  actualizado_por uuid references public.perfiles (id) default auth.uid(),
  -- También es la versión: si otro guardó en el medio, no se pisa en silencio.
  actualizado_en  timestamptz not null default clock_timestamp(),
  eliminado_en    timestamptz
);
create index if not exists cartas_lista_idx on public.cartas (actualizado_en desc) where eliminado_en is null;

create table if not exists public.cartas_versiones (
  id          uuid primary key default gen_random_uuid(),
  carta_id    uuid not null references public.cartas (id) on delete cascade,
  numero      integer not null,
  documento   jsonb not null,
  nota        text,
  usuario_id  uuid references public.perfiles (id) default auth.uid(),
  creado_en   timestamptz not null default now(),
  unique (carta_id, numero)
);

drop trigger if exists cartas_auditoria on public.cartas;
create trigger cartas_auditoria after insert or update or delete on public.cartas for each row execute function public.registrar_auditoria();

alter table public.cartas enable row level security;
alter table public.cartas_versiones enable row level security;
drop policy if exists cartas_ver on public.cartas;
create policy cartas_ver on public.cartas for select to authenticated using (public.tiene_permiso('cartas', 'ver'));
drop policy if exists cartas_versiones_ver on public.cartas_versiones;
create policy cartas_versiones_ver on public.cartas_versiones for select to authenticated using (public.tiene_permiso('cartas', 'ver'));
revoke insert, update, delete on public.cartas, public.cartas_versiones from authenticated, anon;
grant select on public.cartas, public.cartas_versiones to authenticated;

create or replace function public.exigir_editar_cartas()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.tiene_permiso('cartas', 'editar') then raise exception 'No tenés permiso para modificar cartas'; end if;
end;
$$;

-- Nueva carta (idempotente por clave): queda con su versión 1.
create or replace function public.crear_carta(p_nombre text, p_documento jsonb, p_evento_id uuid, p_fecha date, p_origen uuid, p_clave uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  perform public.exigir_editar_cartas();
  if p_clave is not null then
    select id into v_id from public.cartas where clave_envio = p_clave;
    if v_id is not null then return v_id; end if;
  end if;
  insert into public.cartas (nombre, documento, evento_id, fecha, origen_id, clave_envio)
  values (trim(p_nombre), p_documento, p_evento_id, p_fecha, p_origen, p_clave)
  returning id into v_id;
  insert into public.cartas_versiones (carta_id, numero, documento, nota)
  values (v_id, 1, p_documento, case when p_origen is null then 'Carta creada' else 'Creada como copia' end);
  return v_id;
end;
$$;

-- Guardar: solo si nadie guardó en el medio (si no, CONFLICTO; con p_forzar, reemplaza).
-- Cada guardado agrega una versión nueva: nunca se pisa una anterior.
create or replace function public.guardar_carta(p_id uuid, p_nombre text, p_evento_id uuid, p_fecha date, p_documento jsonb, p_version timestamptz, p_forzar boolean, p_nota text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.cartas;
  v_nueva timestamptz;
begin
  perform public.exigir_editar_cartas();
  select * into v from public.cartas where id = p_id and eliminado_en is null for update;
  if not found then raise exception 'La carta no existe'; end if;
  if not p_forzar and p_version is distinct from v.actualizado_en then raise exception 'CONFLICTO'; end if;
  update public.cartas set
    nombre = trim(p_nombre), evento_id = p_evento_id, fecha = p_fecha, documento = p_documento,
    actualizado_por = auth.uid(), actualizado_en = clock_timestamp()
  where id = p_id
  returning actualizado_en into v_nueva;
  insert into public.cartas_versiones (carta_id, numero, documento, nota)
  values (p_id, coalesce((select max(numero) from public.cartas_versiones where carta_id = p_id), 0) + 1, p_documento,
          nullif(trim(coalesce(p_nota, '')), ''));
  return v_nueva;
end;
$$;

create or replace function public.eliminar_carta(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_editar_cartas();
  update public.cartas set eliminado_en = now(), actualizado_por = auth.uid() where id = p_id and eliminado_en is null;
end;
$$;

-- Nombres de quién creó / modificó y del evento.
create or replace function public.datos_cartas(p_ids uuid[])
returns table (id uuid, creador text, modificador text, evento text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, pc.nombre, pm.nombre, e.nombre
  from public.cartas c
  left join public.perfiles pc on pc.id = c.creado_por
  left join public.perfiles pm on pm.id = c.actualizado_por
  left join public.eventos e on e.id = c.evento_id
  where c.id = any (p_ids) and public.tiene_permiso('cartas', 'ver');
$$;

create or replace function public.versiones_carta(p_id uuid)
returns table (numero integer, nota text, usuario text, creado_en timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select v.numero, v.nota, pf.nombre, v.creado_en
  from public.cartas_versiones v
  left join public.perfiles pf on pf.id = v.usuario_id
  where v.carta_id = p_id and public.tiene_permiso('cartas', 'ver')
  order by v.numero desc;
$$;

-- Eventos para asociar una carta (solo nombre y fecha).
create or replace function public.eventos_para_carta()
returns table (id uuid, nombre text, fecha date)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.nombre, e.fecha from public.eventos e
  where public.tiene_permiso('cartas', 'ver') and e.estado <> 'cancelado'
  order by e.fecha desc limit 300;
$$;

revoke execute on function public.exigir_editar_cartas() from public, anon;
revoke execute on function public.crear_carta(text, jsonb, uuid, date, uuid, uuid) from public, anon;
revoke execute on function public.guardar_carta(uuid, text, uuid, date, jsonb, timestamptz, boolean, text) from public, anon;
revoke execute on function public.eliminar_carta(uuid) from public, anon;
revoke execute on function public.datos_cartas(uuid[]) from public, anon;
revoke execute on function public.versiones_carta(uuid) from public, anon;
revoke execute on function public.eventos_para_carta() from public, anon;
grant execute on function public.exigir_editar_cartas() to authenticated;
grant execute on function public.crear_carta(text, jsonb, uuid, date, uuid, uuid) to authenticated;
grant execute on function public.guardar_carta(uuid, text, uuid, date, jsonb, timestamptz, boolean, text) to authenticated;
grant execute on function public.eliminar_carta(uuid) to authenticated;
grant execute on function public.datos_cartas(uuid[]) to authenticated;
grant execute on function public.versiones_carta(uuid) to authenticated;
grant execute on function public.eventos_para_carta() to authenticated;

-- Logos e imágenes subidos (privados: los sube y los entrega el servidor después de verificar permisos).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cartas', 'cartas', false, 10485760, array['image/png', 'image/jpeg', 'image/svg+xml'])
on conflict (id) do nothing;
