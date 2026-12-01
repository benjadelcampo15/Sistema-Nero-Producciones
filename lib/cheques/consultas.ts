import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { Cheque, TipoCheque } from "./tipos";
import type { Empresa } from "@/lib/empresas";

export const CAMPOS_CHEQUE =
  "id, empresa, tipo, estado, electronico, numero, banco, monto, fecha_emision, fecha_pago, contraparte, cuit, evento_id, notas, aviso_enviado_en, evento:eventos(id, nombre)";

export async function listarCheques(tipo: TipoCheque, empresa: Empresa) {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("cheques")
    .select(CAMPOS_CHEQUE)
    .eq("tipo", tipo)
    .eq("empresa", empresa)
    .order("fecha_pago", { ascending: true })
    .limit(500);
  if (error) throw new Error(`No se pudieron leer los cheques: ${error.message}`);
  return ((data ?? []) as unknown as Cheque[]).map((c) => ({ ...c, monto: Number(c.monto) }));
}

/** Todos los cheques emitidos de una empresa (para la proyección mensual), leídos en tandas. */
export async function chequesEmitidos(empresa: Empresa) {
  const supabase = await crearClienteServidor();
  const filas: Cheque[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase
      .from("cheques")
      .select(CAMPOS_CHEQUE)
      .eq("tipo", "emitido")
      .eq("empresa", empresa)
      .order("fecha_pago", { ascending: true })
      .order("id")
      .range(desde, desde + 999);
    if (error) throw new Error(`No se pudieron leer los cheques: ${error.message}`);
    filas.push(...((data ?? []) as unknown as Cheque[]));
    if (!data || data.length < 1000) break;
  }
  return filas.map((c) => ({ ...c, monto: Number(c.monto) }));
}
