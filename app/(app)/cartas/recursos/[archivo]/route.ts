import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import { leerArchivoPlantilla } from "@/lib/cartas/archivos";

const TIPOS: Record<string, string> = { png: "image/png", jpg: "image/jpeg", ttf: "font/ttf" };

/** Fondo, logos y tipografías de la plantilla (para la vista previa del editor). */
export async function GET(_request: Request, { params }: RouteContext<"/cartas/recursos/[archivo]">) {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "cartas", "ver")) return new Response("Sin acceso", { status: 403 });
  const { archivo } = await params;
  const datos = await leerArchivoPlantilla(archivo);
  if (!datos) return new Response("No encontrado", { status: 404 });
  return new Response(new Uint8Array(datos), {
    headers: { "Content-Type": TIPOS[archivo.split(".").pop()!] ?? "application/octet-stream", "Cache-Control": "private, max-age=86400" },
  });
}
