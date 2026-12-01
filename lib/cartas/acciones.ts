"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { exigirPermiso } from "@/lib/auth/sesion";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { medidasImagen } from "./archivos";
import { leerDocumento } from "./consultas";
import { esquemaDocumento, plantillaIsidris, type DocumentoCarta, type Recurso } from "./tipos";

/** Cartas / Menús: solo guardan la carta (y sus versiones). No tocan ningún otro módulo. */

const uuid = z.uuid();
const fecha = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(""), z.null()]).transform((v) => v || null);
const evento = z.union([z.uuid(), z.literal(""), z.null()]).transform((v) => v || null);
const datosCarta = z.object({ nombre: z.string().trim().min(1, "Poné un nombre a la carta").max(120), evento_id: evento, fecha });

/** Documento vacío con el mismo diseño (fondo, cabecera y logos de la plantilla) pero sin productos. */
function cartaEnBlanco(): DocumentoCarta {
  const base = plantillaIsidris();
  return {
    ...base,
    categorias: [
      { id: "cat-1", nombre: "TRAGOS", columna: "izquierda", nuevaFila: false, pagina: 1, visible: true, productos: [{ id: "prod-1", nombre: "Producto", descripcion: "", precio: 0, visible: true }] },
      { id: "cat-2", nombre: "COMBOS", columna: "derecha", nuevaFila: false, pagina: 1, visible: true, productos: [] },
    ],
  };
}

export type EstadoNuevaCarta = { error?: string };

export async function crearCarta(_previo: EstadoNuevaCarta, form: FormData): Promise<EstadoNuevaCarta> {
  await exigirPermiso("cartas", "editar");
  const v = datosCarta.extend({ desde: z.enum(["plantilla", "blanco"]), clave: z.uuid() }).safeParse({
    nombre: form.get("nombre"),
    evento_id: form.get("evento_id"),
    fecha: form.get("fecha"),
    desde: form.get("desde"),
    clave: form.get("clave"),
  });
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Revisá los datos" };
  const documento = v.data.desde === "plantilla" ? plantillaIsidris() : cartaEnBlanco();
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("crear_carta", {
    p_nombre: v.data.nombre, p_documento: documento, p_evento_id: v.data.evento_id, p_fecha: v.data.fecha, p_origen: null, p_clave: v.data.clave,
  });
  if (error || !data) return { error: "No se pudo crear la carta" };
  redirect(`/cartas/${data}`);
}

export type ResultadoGuardar = { error?: string; conflicto?: boolean; version?: string };

/** Guarda la carta entera. Cada guardado deja una versión nueva (las anteriores no se pisan). */
export async function guardarCarta(id: string, datos: unknown, documento: unknown, version: string, forzar = false, nota = ""): Promise<ResultadoGuardar> {
  await exigirPermiso("cartas", "editar");
  if (!uuid.safeParse(id).success) return { error: "Carta inválida" };
  const d = datosCarta.safeParse(datos);
  if (!d.success) return { error: d.error.issues[0]?.message ?? "Revisá los datos de la carta" };
  const doc = esquemaDocumento.safeParse(documento);
  if (!doc.success) return { error: "La carta tiene un dato inválido: revisá precios y textos" };
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("guardar_carta", {
    p_id: id, p_nombre: d.data.nombre, p_evento_id: d.data.evento_id, p_fecha: d.data.fecha, p_documento: doc.data,
    p_version: version, p_forzar: forzar, p_nota: nota.slice(0, 200),
  });
  if (error) {
    if (error.message.includes("CONFLICTO")) return { conflicto: true, error: "Otra persona guardó cambios en esta carta mientras editabas" };
    return { error: "No se pudo guardar la carta" };
  }
  refresh();
  return { version: data as string };
}

/** Copia la carta (por ejemplo, para otra fecha o evento). La original no cambia. */
export async function duplicarCarta(id: string, datos: unknown, clave: string): Promise<{ error?: string }> {
  await exigirPermiso("cartas", "editar");
  if (!uuid.safeParse(id).success || !uuid.safeParse(clave).success) return { error: "Datos inválidos" };
  const d = datosCarta.safeParse(datos);
  if (!d.success) return { error: d.error.issues[0]?.message ?? "Revisá los datos" };
  const supabase = await crearClienteServidor();
  const { data: original } = await supabase.from("cartas").select("documento").eq("id", id).is("eliminado_en", null).maybeSingle();
  const documento = original ? leerDocumento(original.documento) : null;
  if (!documento) return { error: "La carta no existe" };
  const { data, error } = await supabase.rpc("crear_carta", {
    p_nombre: d.data.nombre, p_documento: documento, p_evento_id: d.data.evento_id, p_fecha: d.data.fecha, p_origen: id, p_clave: clave,
  });
  if (error || !data) return { error: "No se pudo duplicar la carta" };
  redirect(`/cartas/${data}`);
}

export async function eliminarCarta(id: string): Promise<{ error?: string }> {
  await exigirPermiso("cartas", "editar");
  if (!uuid.safeParse(id).success) return { error: "Carta inválida" };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("eliminar_carta", { p_id: id });
  if (error) return { error: "No se pudo eliminar la carta" };
  redirect("/cartas");
}

/** Contenido de una versión anterior (para revisarla y, si se quiere, guardarla como la actual). */
export async function leerVersionCarta(id: string, numero: number): Promise<{ error?: string; documento?: DocumentoCarta }> {
  await exigirPermiso("cartas", "ver");
  if (!uuid.safeParse(id).success || !Number.isInteger(numero)) return { error: "Datos inválidos" };
  const supabase = await crearClienteServidor();
  const { data } = await supabase.from("cartas_versiones").select("documento").eq("carta_id", id).eq("numero", numero).maybeSingle();
  const documento = data ? leerDocumento(data.documento) : null;
  return documento ? { documento } : { error: "No se encontró esa versión" };
}

const MAXIMO = 10 * 1024 * 1024;

/**
 * Sube un logo o imagen: el archivo para dibujar (PNG o JPG; un SVG llega ya
 * convertido a PNG desde el navegador) y el original tal como lo eligió el usuario.
 */
export async function subirImagenCarta(form: FormData): Promise<{ error?: string; recurso?: Recurso }> {
  await exigirPermiso("cartas", "editar");
  const archivo = form.get("archivo");
  const original = form.get("original");
  const nombre = String(form.get("nombre") ?? "").slice(0, 200);
  if (!(archivo instanceof File) || archivo.size === 0) return { error: "Elegí una imagen" };
  if (archivo.size > MAXIMO || (original instanceof File && original.size > MAXIMO)) return { error: "La imagen pesa más de 10 MB" };
  const buffer = Buffer.from(await archivo.arrayBuffer());
  const medidas = medidasImagen(buffer);
  if (!medidas) return { error: "El archivo no es una imagen PNG o JPG válida" };
  if (medidas.ancho > 12000 || medidas.alto > 12000) return { error: "La imagen es demasiado grande (máximo 12.000 píxeles por lado)" };

  const admin = crearClienteAdmin();
  const ruta = `subidos/${crypto.randomUUID()}.${medidas.tipo}`;
  const tipoMime = medidas.tipo === "png" ? "image/png" : "image/jpeg";
  const { error } = await admin.storage.from("cartas").upload(ruta, buffer, { contentType: tipoMime });
  if (error) return { error: "No se pudo subir la imagen" };

  let rutaOriginal = ruta;
  if (original instanceof File && original.size > 0) {
    const texto = Buffer.from(await original.arrayBuffer());
    const esSvg = /<svg[\s>]/i.test(texto.subarray(0, 4096).toString("utf8"));
    if (!esSvg) return { error: "El archivo original no es un SVG válido" };
    rutaOriginal = `subidos/${crypto.randomUUID()}.svg`;
    const { error: e2 } = await admin.storage.from("cartas").upload(rutaOriginal, texto, { contentType: "image/svg+xml" });
    if (e2) return { error: "No se pudo subir el archivo original" };
  }
  return { recurso: { tipo: "subido", ruta, original: rutaOriginal, nombre, ancho: medidas.ancho, alto: medidas.alto } };
}
