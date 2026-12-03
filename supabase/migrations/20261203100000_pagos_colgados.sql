-- PAGOS "COLGADOS" DE CUENTA CORRIENTE
-- Si se eliminaba (desde Financiero o por la sincronización de una planilla) un
-- movimiento que estaba pagado por un pago de cuenta corriente, el pago quedaba
-- imputado a algo eliminado: la tabla de la cuenta lo mostraba pero el saldo de
-- arriba no, y el pago ya no se podía eliminar ni editar ("No se pudo eliminar",
-- "El movimiento está eliminado").

-- 1) Al eliminar un movimiento pagado, el pago lo suelta: ese importe del pago
--    queda como saldo a favor del proveedor o cliente (no se pierde ni se cuelga).
--    Las funciones de pagos (anular, liberar) ya ponen pago_id en null: esas no pasan por acá.
create or replace function public.transacciones_liberar_pago()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.eliminado_en is null and new.eliminado_en is not null
     and old.pago_id is not null and new.pago_id is not distinct from old.pago_id then
    delete from public.pago_aplicaciones where transaccion_id = new.id;
    new.pago_id := null;
  end if;
  return new;
end;
$$;
drop trigger if exists transacciones_liberar_pago on public.transacciones;
create trigger transacciones_liberar_pago before update of eliminado_en on public.transacciones
  for each row execute function public.transacciones_liberar_pago();

-- 2) Anular (eliminar o editar) un pago no se traba si algo de lo que cubría ya
--    está eliminado: eso no tiene nada que devolver a pendiente.
create or replace function public.anular_pago(p_pago_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pago public.pagos_cuenta;
  a public.pago_aplicaciones;
  v_madre public.transacciones;
  v_parte public.transacciones;
begin
  select * into v_pago from public.pagos_cuenta where id = p_pago_id and anulado_en is null for update;
  if not found then
    raise exception 'El pago no existe o ya está anulado';
  end if;
  if not (
    (select public.tiene_permiso('financiero', 'editar'))
    or (v_pago.tipo = 'pago' and (select public.tiene_permiso('facturas', 'editar')))
    or (v_pago.tipo = 'cobro' and (select public.tiene_permiso('facturar', 'editar')))
  ) then
    raise exception 'No tenés permiso para anular pagos';
  end if;

  for a in select * from public.pago_aplicaciones where pago_id = p_pago_id loop
    select * into v_parte from public.transacciones where id = a.transaccion_id for update;
    -- Ya eliminado: no hay nada que volver a pendiente.
    if not found or v_parte.eliminado_en is not null then
      continue;
    end if;
    if a.dividida_de is not null then
      select * into v_madre from public.transacciones
      where id = a.dividida_de and estado = 'pendiente' and eliminado_en is null
      for update;
      if found then
        update public.transacciones
        set monto = monto + v_parte.monto,
            iva = case when iva is null and v_parte.iva is null then null else coalesce(iva, 0) + coalesce(v_parte.iva, 0) end
        where id = v_madre.id;
        update public.transacciones set eliminado_en = now(), pago_id = null where id = v_parte.id;
        continue;
      end if;
    end if;
    update public.transacciones
    set estado = 'pendiente', fecha = a.fecha_anterior, medio_pago = a.medio_anterior, pago_id = null
    where id = v_parte.id;
  end loop;

  update public.pagos_cuenta set anulado_en = now() where id = p_pago_id;
end
$$;

-- 3) Reparación de los que ya quedaron colgados: los pagos vigentes sueltan lo
--    imputado a movimientos eliminados (ese importe queda como saldo a favor).
--    No se cambia ningún importe, fecha ni movimiento.
do $$
declare v_cuantas int;
begin
  delete from public.pago_aplicaciones pa
  using public.transacciones t, public.pagos_cuenta p
  where t.id = pa.transaccion_id and p.id = pa.pago_id
    and t.eliminado_en is not null and p.anulado_en is null;
  get diagnostics v_cuantas = row_count;
  raise notice 'Imputaciones colgadas liberadas: %', v_cuantas;
end $$;
