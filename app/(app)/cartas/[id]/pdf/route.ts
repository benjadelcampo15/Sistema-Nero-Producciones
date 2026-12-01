import type { NextRequest } from "next/server";
import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import { obtenerCarta } from "@/lib/cartas/consultas";
import { fuentesCarta, imagenesCarta } from "@/lib/cartas/archivos";
import { pdfCarta } from "@/lib/cartas/pdf";

/**
 * PDF de la carta guardada, listo para imprimir (A3; con ?tamano=A4, la misma
 * carta achicada). Con ?imprimir=1 se abre en el navegador para imprimir. Solo lee.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/cartas/[id]/pdf">) {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "cartas", "ver")) return new Response("Sin acceso", { status: 403 });
  const { id } = await params;
  const carta = await obtenerCarta(id);
  if (!carta) return new Response("Carta no encontrada", { status: 404 });
  const tamano = request.nextUrl.searchParams.get("tamano") === "A4" ? "A4" : "A3";
  const [fuentes, imagenes] = await Promise.all([fuentesCarta(), imagenesCarta(carta.documento)]);
  const archivo = await pdfCarta(carta.documento, carta.nombre, { fuentes, imagenes }, tamano);
  const nombre = `${carta.nombre} ${tamano}.pdf`.replace(/[\\/:]/g, "-").replace(/[*?"<>|]/g, "");
  const ascii = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "");
  const imprimir = request.nextUrl.searchParams.get("imprimir") === "1";
  return new Response(new Uint8Array(archivo), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${imprimir ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      "Cache-Control": "no-store",
    },
  });
}
