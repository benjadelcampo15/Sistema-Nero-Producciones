import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { esquemaDocumento, type CartaGuardada, type DocumentoCarta } from "./tipos";

type Datos = Map<string, { creador: string | null; modificador: string | null; evento: string | null }>;

async function datos(ids: string[]): Promise<Datos> {
  if (!ids.length) return new Map();
  const supabase = await crearClienteServidor();
  const { data } = await supabase.rpc("datos_cartas", { p_ids: ids });
  return new Map(((data ?? []) as { id: string; creador: string | null; modificador: string | null; evento: string | null }[]).map((d) => [d.id, d]));
}

/** Un documento guardado, validado (si algo no cierra, se informa en lugar de romper la pantalla). */
export function leerDocumento(valor: unknown): DocumentoCarta | null {
  const v = esquemaDocumento.safeParse(valor);
  return v.success ? v.data : null;
}

export type ResumenCarta = {
  id: string;
  nombre: string;
  evento: string | null;
  fecha: string | null;
  productos: number;
  actualizado_en: string;
  modificador: string | null;
  origen_id: string | null;
};

export async function listarCartas(): Promise<ResumenCarta[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("cartas")
    .select("id, nombre, fecha, documento, actualizado_en, origen_id")
    .is("eliminado_en", null)
    .order("actualizado_en", { ascending: false })
    .limit(300);
  if (error) throw new Error(`No se pudieron leer las cartas: ${error.message}`);
  const filas = data ?? [];
  const d = await datos(filas.map((f) => f.id));
  return filas.map((f) => {
    const doc = leerDocumento(f.documento);
    return {
      id: f.id,
      nombre: f.nombre,
      evento: d.get(f.id)?.evento ?? null,
      fecha: f.fecha,
      productos: doc ? doc.categorias.reduce((s, c) => s + c.productos.length, 0) : 0,
      actualizado_en: f.actualizado_en,
      modificador: d.get(f.id)?.modificador ?? null,
      origen_id: f.origen_id,
    };
  });
}

export async function obtenerCarta(id: string): Promise<CartaGuardada | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("cartas")
    .select("id, nombre, evento_id, fecha, documento, creado_en, actualizado_en")
    .eq("id", id)
    .is("eliminado_en", null)
    .maybeSingle();
  if (!data) return null;
  const documento = leerDocumento(data.documento);
  if (!documento) throw new Error("La carta guardada tiene un formato que no se reconoce");
  const d = await datos([id]);
  return {
    id: data.id,
    nombre: data.nombre,
    evento_id: data.evento_id,
    evento: d.get(id)?.evento ?? null,
    fecha: data.fecha,
    documento,
    creado_en: data.creado_en,
    actualizado_en: data.actualizado_en,
    creador: d.get(id)?.creador ?? null,
    modificador: d.get(id)?.modificador ?? null,
  };
}

export type VersionCarta = { numero: number; nota: string | null; usuario: string | null; creado_en: string };

export async function versionesCarta(id: string): Promise<VersionCarta[]> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.rpc("versiones_carta", { p_id: id });
  return (data ?? []) as VersionCarta[];
}

export async function eventosParaCarta() {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.rpc("eventos_para_carta");
  return (data ?? []) as { id: string; nombre: string; fecha: string }[];
}
