import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { ARCHIVOS_PLANTILLA, type DocumentoCarta } from "./tipos";

/** Fondo, logos y tipografías de la plantilla: viven con el código (lib/cartas/recursos). */
export async function leerArchivoPlantilla(archivo: string) {
  if (!ARCHIVOS_PLANTILLA.has(archivo)) return null;
  return readFile(path.join(process.cwd(), "lib", "cartas", "recursos", archivo));
}

/** Imagen subida a la carta (bucket privado). Solo rutas "subidos/<uuid>.<ext>". */
export async function leerArchivoSubido(ruta: string) {
  if (!/^subidos\/[0-9a-f-]{36}\.(png|jpg|svg)$/.test(ruta)) return null;
  const { data, error } = await crearClienteAdmin().storage.from("cartas").download(ruta);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

export async function fuentesCarta() {
  const [titulo, cuerpo] = await Promise.all([leerArchivoPlantilla("marcellus.ttf"), leerArchivoPlantilla("archivo-narrow.ttf")]);
  return { titulo: titulo!, cuerpo: cuerpo! };
}

/** Las imágenes que usa la carta (fondo, logos, decoraciones), listas para el PDF. */
export async function imagenesCarta(doc: DocumentoCarta) {
  const usados = new Set<string>([
    ...(doc.fondo ? [doc.fondo] : []),
    ...(doc.logoCabecera ? [doc.logoCabecera] : []),
    ...doc.logos.filter((l) => l.visible).map((l) => l.recurso),
    ...doc.decoraciones.filter((d) => d.visible).map((d) => d.recurso),
  ]);
  const imagenes = new Map<string, Buffer>();
  await Promise.all(
    [...usados].map(async (id) => {
      const r = doc.recursos[id];
      if (!r) return;
      const b = r.tipo === "plantilla" ? await leerArchivoPlantilla(r.archivo) : await leerArchivoSubido(r.ruta);
      if (b) imagenes.set(id, b);
    }),
  );
  return imagenes;
}

/** Ancho y alto en píxeles de un PNG o JPG (leyendo su cabecera). */
export function medidasImagen(b: Buffer): { tipo: "png" | "jpg"; ancho: number; alto: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { tipo: "png", ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marca = b[i + 1];
      const largo = b.readUInt16BE(i + 2);
      // SOF0..SOF15 (menos DHT, JPG y DAC): ahí están las medidas.
      if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) return { tipo: "jpg", alto: b.readUInt16BE(i + 5), ancho: b.readUInt16BE(i + 7) };
      i += 2 + largo;
    }
  }
  return null;
}
