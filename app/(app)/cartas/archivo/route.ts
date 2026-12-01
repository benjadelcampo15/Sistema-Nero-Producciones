import type { NextRequest } from "next/server";
import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import { leerArchivoSubido } from "@/lib/cartas/archivos";

/**
 * Imágenes subidas a las cartas (bucket privado). Los SVG originales se
 * descargan como archivo: no se muestran en el navegador.
 */
export async function GET(request: NextRequest) {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "cartas", "ver")) return new Response("Sin acceso", { status: 403 });
  const ruta = request.nextUrl.searchParams.get("ruta") ?? "";
  const datos = await leerArchivoSubido(ruta);
  if (!datos) return new Response("No encontrado", { status: 404 });
  const ext = ruta.split(".").pop();
  const svg = ext === "svg";
  return new Response(new Uint8Array(datos), {
    headers: {
      "Content-Type": svg ? "image/svg+xml" : ext === "png" ? "image/png" : "image/jpeg",
      "Cache-Control": "private, max-age=86400, immutable",
      ...(svg ? { "Content-Disposition": `attachment; filename="logo-original.svg"`, "Content-Security-Policy": "default-src 'none'; sandbox" } : {}),
    },
  });
}
