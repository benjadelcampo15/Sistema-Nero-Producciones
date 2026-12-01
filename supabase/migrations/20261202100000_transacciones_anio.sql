-- AÑO DE IMPUTACIÓN de cada movimiento: el ejercicio al que corresponde
-- (2025, 2026…), aunque no se sepa la fecha exacta. Lo usan el filtro Año de
-- Financiero y el Cuadro anual.
--   anio_manual = false: el año sale solo de la fecha (y cambia si cambia la fecha).
--   anio_manual = true:  lo eligió una persona (o lo dejó sin asignar a propósito):
--                        cambiar la fecha después no lo pisa.
-- No cambia fechas, importes, estados ni ningún otro dato.

alter table public.transacciones add column if not exists anio smallint;
alter table public.transacciones add column if not exists anio_manual boolean not null default false;
alter table public.transacciones drop constraint if exists transacciones_anio_rango;
alter table public.transacciones add constraint transacciones_anio_rango check (anio is null or anio between 1990 and 2100);

-- Datos existentes: el año de su fecha; los que no tienen fecha quedan sin asignar
-- (para clasificarlos a mano). Sin disparadores: no es una edición de nadie.
alter table public.transacciones disable trigger user;
update public.transacciones set anio = extract(year from fecha)::smallint where fecha is not null and anio is null and not anio_manual;
alter table public.transacciones enable trigger user;

create or replace function public.transacciones_anio_automatico()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.anio_manual then
    new.anio := case when new.fecha is null then null else extract(year from new.fecha)::smallint end;
  end if;
  return new;
end;
$$;
drop trigger if exists transacciones_anio on public.transacciones;
create trigger transacciones_anio before insert or update on public.transacciones
  for each row execute function public.transacciones_anio_automatico();

create index if not exists transacciones_empresa_anio_idx on public.transacciones (empresa, anio) where eliminado_en is null;
