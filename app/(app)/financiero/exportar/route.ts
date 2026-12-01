import type { NextRequest } from "next/server";
import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import { leerFiltros, obtenerHistorico, obtenerTransacciones } from "@/lib/financiero/consultas";
import { NOMBRE_ESTADO_MOVIMIENTO, NOMBRE_MEDIO_PAGO } from "@/lib/financiero/tipos";
import { NOMBRE_EMPRESA } from "@/lib/empresas";
import { formatoFecha } from "@/lib/formato";

/** CSV para Excel en español: separador ";" , coma decimal y BOM para los acentos. */
export async function GET(request: NextRequest) {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "financiero", "ver")) {
    return new Response("Sin acceso", { status: 403 });
  }

  const filtros = leerFiltros(Object.fromEntries(request.nextUrl.searchParams));
  // Histórico: todos los movimientos de la selección (con fecha y sin fecha), completos, y sus totales.
  const historico = filtros.periodo === "historico" ? await obtenerHistorico(filtros) : null;
  const transacciones = historico ? [...historico.conFecha, ...historico.sinFecha] : (await obtenerTransacciones(filtros)).transacciones;

  const celda = (valor: string) => {
    // Evita que Excel interprete el texto como fórmula (inyección CSV).
    const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
    return `"${seguro.replace(/"/g, '""')}"`;
  };
  const numero = (n: number) => n.toFixed(2).replace(".", ",");

  const encabezado = [
    "Fecha", "Año", "Empresa", "Tipo", "Estado", "Descripción", "Categoría", "Evento", "Proveedor / Cuenta",
    "Medio de pago", "Monto", "Facturado", "IVA", "IIBB", "Notas",
  ];
  // Columnas numéricas: van sin comillas para que Excel las tome como números.
  const numericas = new Set(["Monto", "IVA", "IIBB"].map((c) => encabezado.indexOf(c)));

  const filas = transacciones.map((t) => [
    t.fecha ? formatoFecha(t.fecha) : "Sin fecha",
    t.anio === null ? "Sin asignar" : String(t.anio),
    NOMBRE_EMPRESA[t.empresa],
    t.tipo === "ingreso" ? "Ingreso" : "Egreso",
    NOMBRE_ESTADO_MOVIMIENTO[t.estado],
    t.descripcion,
    t.categoria.nombre,
    t.evento?.nombre ?? "",
    t.contraparte ?? "",
    NOMBRE_MEDIO_PAGO[t.medio_pago],
    numero(t.tipo === "ingreso" ? t.monto : -t.monto),
    t.facturado ? "Sí" : "No",
    t.iva !== null ? numero(t.iva) : "",
    t.iibb !== null ? numero(t.iibb) : "",
    t.notas ?? "",
  ]);

  // Totales históricos: los mismos números que las tarjetas de Financiero.
  const pie: string[] = [];
  if (historico) {
    const clave = filtros.estado ? "total" : "real";
    const etiqueta = filtros.estado ? NOMBRE_ESTADO_MOVIMIENTO[filtros.estado].toLowerCase() : "real";
    const linea = (texto: string, n: number) => `${celda(texto)};${numero(n)}`;
    const sufijo = filtros.anio ? (filtros.anio === "sin" ? "sin año" : filtros.anio) : "históricos";
    pie.push("", celda(`Totales ${filtros.anio ? (filtros.anio === "sin" ? "sin año asignado" : `del año ${filtros.anio}`) : "históricos"} (${etiqueta}) · ${historico.conFecha.length} con fecha + ${historico.sinFecha.length} sin fecha`));
    pie.push(linea(`Total ingresos ${sufijo}`, historico.totales[clave].ingresos));
    pie.push(linea(`Total egresos ${sufijo}`, historico.totales[clave].egresos));
    pie.push(linea(`Resultado ${filtros.anio ? sufijo : "histórico"}`, historico.totales[clave].resultado));
    if (historico.sinFecha.length) {
      pie.push(linea("Ingresos sin fecha (incluidos)", historico.totalesSinFecha[clave].ingresos));
      pie.push(linea("Egresos sin fecha (incluidos)", historico.totalesSinFecha[clave].egresos));
    }
    if (!filtros.estado) {
      pie.push(linea("Con pendientes y proyectados: ingresos", historico.totales.total.ingresos));
      pie.push(linea("Con pendientes y proyectados: egresos", historico.totales.total.egresos));
      pie.push(linea("Con pendientes y proyectados: resultado", historico.totales.total.resultado));
    }
  }

  const csv =
    "﻿" +
    [encabezado.map(celda).join(";"), ...filas.map((f) => f.map((v, i) => (numericas.has(i) ? v : celda(v))).join(";")), ...pie].join(
      "\r\n",
    );

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="movimientos_${filtros.empresa}_${filtros.anio ? `anio-${filtros.anio}_` : ""}${historico ? "historico" : `${filtros.desde}_${filtros.hasta}`}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
