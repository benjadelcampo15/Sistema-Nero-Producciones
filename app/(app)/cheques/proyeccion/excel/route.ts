import type { NextRequest } from "next/server";
import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import { chequesEmitidos } from "@/lib/cheques/consultas";
import { calcularProyeccion, leerFiltrosProyeccion } from "@/lib/cheques/proyeccion";
import { excelProyeccion } from "@/lib/cheques/exportar";
import { NOMBRE_EMPRESA, leerEmpresa } from "@/lib/empresas";
import { formatoFechaHora, hoy } from "@/lib/formato";

/** Excel de la proyección mensual de cheques emitidos (con los filtros de la pantalla). Solo lee. */
export async function GET(request: NextRequest) {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "cheques", "ver")) return new Response("Sin acceso", { status: 403 });
  const p = Object.fromEntries(request.nextUrl.searchParams);
  const empresa = leerEmpresa(p.empresa);
  const f = leerFiltrosProyeccion(p);
  const pr = calcularProyeccion(await chequesEmitidos(empresa), f, hoy());
  const archivo = await excelProyeccion(pr, empresa, f, formatoFechaHora(new Date().toISOString()));
  const nombre = `PROYECCION_CHEQUES_${NOMBRE_EMPRESA[empresa].toUpperCase().normalize("NFD").replace(/[^A-Z0-9]/g, "")}_${hoy()}.xlsx`;
  return new Response(new Uint8Array(archivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Cache-Control": "no-store",
    },
  });
}
