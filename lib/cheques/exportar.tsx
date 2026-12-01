import "server-only";
import ExcelJS from "exceljs";
import { Document, Font, G, Page, Rect, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { NOMBRE_EMPRESA, type Empresa } from "@/lib/empresas";
import { formatoFecha, formatoPesos } from "@/lib/formato";
import { MESES_CORTOS, NOMBRE_FILTRO_ESTADO, nombreMes, type FiltrosProyeccion, type Proyeccion } from "./proyeccion";
import { nombreEstado } from "./tipos";

Font.registerHyphenationCallback((p) => [p]);

const PESOS = '"$ "#,##0.00;[Red]-"$ "#,##0.00';
const OSCURO = "FF1C1917";

export function descripcionFiltros(f: FiltrosProyeccion) {
  return [NOMBRE_FILTRO_ESTADO[f.estado], f.anio ? `Año ${f.anio}` : null, f.mes ? `Mes ${f.mes}` : null, f.banco ? `Banco ${f.banco}` : null].filter(Boolean).join(" · ");
}

/** Excel: la proyección mensual (con fórmulas de total) y el detalle de cada cheque por vencimiento. Solo lee. */
export async function excelProyeccion(pr: Proyeccion, empresa: Empresa, f: FiltrosProyeccion, emitido: string) {
  const libro = new ExcelJS.Workbook();
  libro.creator = "Planix";
  libro.calcProperties = { fullCalcOnLoad: true };
  const encabezado = (fila: ExcelJS.Row) => {
    fila.eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: OSCURO } };
    });
    fila.height = 22;
  };

  const h = libro.addWorksheet("Proyección mensual", { views: [{ state: "frozen", ySplit: 9 }] });
  [24, 14, 20, 22].forEach((w, i) => (h.getColumn(i + 1).width = w));
  h.getCell("A1").value = `Proyección mensual de cheques emitidos · ${NOMBRE_EMPRESA[empresa]}`;
  h.getCell("A1").font = { bold: true, size: 14 };
  h.getCell("A2").value = `${descripcionFiltros(f)} · por fecha de vencimiento · todos en pesos`;
  h.getCell("A2").font = { color: { argb: "FF78716C" } };
  h.getCell("A3").value = `Exportado de Planix el ${emitido}. Informativo: no son pagos registrados.`;
  h.getCell("A3").font = { color: { argb: "FFA8A29E" }, size: 9 };
  const ind = pr.indicadores;
  h.getRow(5).values = ["Total pendiente", "Vencen este mes", "Vencen el próximo mes", "Vencidos sin debitar"];
  h.getRow(6).values = [ind.total.importe, ind.esteMes.importe, ind.proximoMes.importe, ind.vencidos.importe];
  h.getRow(5).eachCell((c) => (c.font = { size: 9, color: { argb: "FF78716C" } }));
  h.getRow(6).eachCell((c) => {
    c.numFmt = PESOS;
    c.font = { bold: true };
  });
  h.getRow(9).values = ["Mes", "Cheques", "Importe", "Vencido sin debitar"];
  encabezado(h.getRow(9));
  pr.meses.forEach((m, i) => {
    const r = h.getRow(10 + i);
    r.values = [m.nombre, m.cantidad, m.importe, m.importeVencido || null];
    r.getCell(3).numFmt = PESOS;
    r.getCell(4).numFmt = PESOS;
    if (m.destacado) r.getCell(3).font = { bold: true, color: { argb: "FFB45309" } };
    if (m.importeVencido) r.getCell(4).font = { color: { argb: "FFB91C1C" } };
  });
  const fin = 9 + pr.meses.length;
  const t = h.getRow(fin + 1);
  const hay = pr.meses.length > 0;
  t.values = [
    "TOTAL",
    hay ? { formula: `SUM(B10:B${fin})`, result: pr.total.cantidad } : 0,
    hay ? { formula: `SUM(C10:C${fin})`, result: pr.total.importe } : 0,
    hay ? { formula: `SUM(D10:D${fin})`, result: pr.total.importeVencido } : 0,
  ];
  t.eachCell({ includeEmpty: true }, (c) => {
    c.font = { bold: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F5F4" } };
    c.border = { top: { style: "thin", color: { argb: "FF78716C" } } };
  });
  t.getCell(3).numFmt = PESOS;
  t.getCell(4).numFmt = PESOS;

  const d = libro.addWorksheet("Detalle por vencimiento", { views: [{ state: "frozen", ySplit: 1 }] });
  [14, 18, 16, 22, 36, 18, 22, 12].forEach((w, i) => (d.getColumn(i + 1).width = w));
  d.getRow(1).values = ["Vencimiento", "Mes", "N° de cheque", "Banco", "Beneficiario / proveedor", "Importe", "Estado", "Vencido"];
  encabezado(d.getRow(1));
  pr.cheques.forEach((c, i) => {
    const r = d.getRow(2 + i);
    r.values = [formatoFecha(c.fecha_pago), nombreMes(c.fecha_pago.slice(0, 7)), c.numero ?? "", c.banco ?? "", c.contraparte, c.monto, nombreEstado(c.tipo, c.estado), pr.esVencido(c) ? "Sí" : ""];
    r.getCell(6).numFmt = PESOS;
    if (pr.esVencido(c)) r.getCell(8).font = { bold: true, color: { argb: "FFB91C1C" } };
  });
  if (pr.cheques.length) {
    const r = d.getRow(2 + pr.cheques.length);
    r.values = ["TOTAL", "", "", "", `${pr.cheques.length} cheques`, { formula: `SUM(F2:F${1 + pr.cheques.length})`, result: pr.total.importe }];
    r.font = { bold: true };
    r.getCell(6).numFmt = PESOS;
    d.autoFilter = { from: "A1", to: `H${1 + pr.cheques.length}` };
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
}

const e = StyleSheet.create({
  pagina: { paddingTop: 32, paddingBottom: 42, paddingHorizontal: 32, fontSize: 9, fontFamily: "Helvetica", color: "#1c1917" },
  h1: { fontSize: 15, fontFamily: "Helvetica-Bold" },
  h2: { fontSize: 11.5, fontFamily: "Helvetica-Bold", marginTop: 14, marginBottom: 5 },
  nota: { fontSize: 7.5, color: "#78716c" },
  negrita: { fontFamily: "Helvetica-Bold" },
  tarjetas: { flexDirection: "row", gap: 6, marginTop: 10 },
  tarjeta: { flex: 1, borderWidth: 0.6, borderColor: "#d6d3d1", borderRadius: 4, padding: 6 },
  etiqueta: { fontSize: 6.5, color: "#78716c", textTransform: "uppercase" },
  cifra: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 2 },
  cab: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#1c1917", paddingVertical: 3 },
  fila: { flexDirection: "row", borderBottomWidth: 0.4, borderBottomColor: "#e7e5e4", paddingVertical: 2.5 },
  total: { flexDirection: "row", borderTopWidth: 1, borderTopColor: "#1c1917", paddingVertical: 3 },
  pie: { position: "absolute", bottom: 16, left: 32, right: 32, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: "#a8a29e" },
});

function Barras({ pr }: { pr: Proyeccion }) {
  const meses = pr.meses.slice(0, 36);
  if (!meses.length) return null;
  const W = 531, H = 150, izq = 4, abajo = 22;
  const max = Math.max(...meses.map((m) => m.importe), 1);
  const ancho = (W - izq) / meses.length;
  const barra = Math.min(26, ancho * 0.62);
  const y = (v: number) => 8 + (H - abajo - 8) * (1 - v / max);
  return (
    <Svg width={W} height={H}>
      {meses.map((m, i) => {
        const x = izq + i * ancho + (ancho - barra) / 2;
        return (
          <G key={m.clave}>
            {m.importe > 0 && <Rect x={x} y={y(m.importe)} width={barra} height={Math.max(0.8, y(0) - y(m.importe))} fill={m.destacado ? "#b45309" : "#57534e"} />}
            {m.importeVencido > 0 && <Rect x={x} y={y(m.importeVencido)} width={barra} height={Math.max(0.8, y(0) - y(m.importeVencido))} fill="#b91c1c" />}
          </G>
        );
      })}
    </Svg>
  );
}

function InformeProyeccion({ pr, empresa, f, emitido }: { pr: Proyeccion; empresa: Empresa; f: FiltrosProyeccion; emitido: string }) {
  const ind = pr.indicadores;
  const anchos = [34, 18, 24, 24];
  return (
    <Document title={`Proyección de cheques - ${NOMBRE_EMPRESA[empresa]}`} author="Planix" creator="Planix">
      <Page size="A4" style={e.pagina}>
        <Text style={e.h1}>Proyección mensual de cheques emitidos</Text>
        <Text style={{ color: "#57534e", marginTop: 2 }}>{NOMBRE_EMPRESA[empresa]} · {descripcionFiltros(f)} · por fecha de vencimiento · emitido el {emitido}</Text>
        <View style={e.tarjetas}>
          {([
            ["Total pendiente", ind.total],
            ["Vencen este mes", ind.esteMes],
            ["Vencen el próximo mes", ind.proximoMes],
            ["Vencidos sin debitar", ind.vencidos],
          ] as const).map(([t, v]) => (
            <View key={t} style={[e.tarjeta, t.startsWith("Vencidos") && v.cantidad ? { borderColor: "#b91c1c" } : {}]}>
              <Text style={e.etiqueta}>{t}</Text>
              <Text style={[e.cifra, t.startsWith("Vencidos") && v.cantidad ? { color: "#b91c1c" } : {}]}>{formatoPesos(v.importe)}</Text>
              <Text style={e.nota}>{v.cantidad} cheque{v.cantidad === 1 ? "" : "s"}</Text>
            </View>
          ))}
        </View>

        <Text style={e.h2}>Por mes de vencimiento</Text>
        <Barras pr={pr} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 2, marginBottom: 6 }}>
          {pr.meses.slice(0, 36).map((m) => (
            <Text key={m.clave} style={[e.nota, { width: Math.max(10, 527 / Math.min(36, pr.meses.length || 1)) - 2, textAlign: "center" }]}>{MESES_CORTOS[m.mes - 1]}</Text>
          ))}
        </View>
        <Text style={e.nota}>Gris: importe del mes · ocre: meses con más compromisos · rojo: vencido sin debitar.</Text>

        <View style={[e.cab, { marginTop: 8 }]}>
          {["Mes", "Cheques", "Importe", "Vencido sin debitar"].map((t, i) => (
            <Text key={t} style={[e.negrita, { width: `${anchos[i]}%`, textAlign: i ? "right" : "left" }]}>{t}</Text>
          ))}
        </View>
        {pr.meses.map((m) => (
          <View key={m.clave} style={e.fila} wrap={false}>
            <Text style={{ width: `${anchos[0]}%` }}>{m.nombre}{m.destacado ? "  (mayor compromiso)" : ""}</Text>
            <Text style={{ width: `${anchos[1]}%`, textAlign: "right" }}>{m.cantidad}</Text>
            <Text style={[{ width: `${anchos[2]}%`, textAlign: "right" }, m.destacado ? { ...e.negrita, color: "#b45309" } : {}]}>{formatoPesos(m.importe)}</Text>
            <Text style={{ width: `${anchos[3]}%`, textAlign: "right", color: m.importeVencido ? "#b91c1c" : "#a8a29e" }}>{m.importeVencido ? formatoPesos(m.importeVencido) : "—"}</Text>
          </View>
        ))}
        <View style={e.total} wrap={false}>
          <Text style={[e.negrita, { width: `${anchos[0]}%` }]}>Total</Text>
          <Text style={[e.negrita, { width: `${anchos[1]}%`, textAlign: "right" }]}>{pr.total.cantidad}</Text>
          <Text style={[e.negrita, { width: `${anchos[2]}%`, textAlign: "right" }]}>{formatoPesos(pr.total.importe)}</Text>
          <Text style={[e.negrita, { width: `${anchos[3]}%`, textAlign: "right", color: pr.total.importeVencido ? "#b91c1c" : "#a8a29e" }]}>{pr.total.importeVencido ? formatoPesos(pr.total.importeVencido) : "—"}</Text>
        </View>

        <Text style={e.h2} break={pr.meses.length > 12}>Detalle por vencimiento</Text>
        {pr.meses.filter((m) => m.cantidad).map((m) => (
          <View key={m.clave} wrap={false} style={{ marginBottom: 6 }}>
            <Text style={[e.negrita, { marginBottom: 2 }]}>{m.nombre} · {m.cantidad} cheque{m.cantidad === 1 ? "" : "s"} · {formatoPesos(m.importe)}</Text>
            {(pr.porMes.get(m.clave) ?? []).map((c) => (
              <View key={c.id} style={[e.fila, pr.esVencido(c) ? { backgroundColor: "#fef2f2" } : {}]}>
                <Text style={{ width: "13%" }}>{formatoFecha(c.fecha_pago)}</Text>
                <Text style={{ width: "14%" }}>{c.numero ?? "—"}</Text>
                <Text style={{ width: "17%" }}>{c.banco ?? "—"}</Text>
                <Text style={{ width: "28%" }}>{c.contraparte}</Text>
                <Text style={{ width: "15%", textAlign: "right" }}>{formatoPesos(c.monto)}</Text>
                <Text style={{ width: "13%", textAlign: "right", color: pr.esVencido(c) ? "#b91c1c" : "#57534e" }}>{pr.esVencido(c) ? "Vencido" : nombreEstado(c.tipo, c.estado)}</Text>
              </View>
            ))}
          </View>
        ))}
        {!pr.cheques.length && <Text style={e.nota}>No hay cheques con estos filtros.</Text>}
        <Text style={[e.nota, { marginTop: 8 }]}>Informativo: sale de los cheques cargados en Planix; no son pagos registrados ni movimientos de Financiero. Todos los importes en pesos.</Text>

        <View style={e.pie} fixed>
          <Text>Planix · Proyección de cheques · {NOMBRE_EMPRESA[empresa]}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function pdfProyeccion(pr: Proyeccion, empresa: Empresa, f: FiltrosProyeccion, emitido: string) {
  return renderToBuffer(<InformeProyeccion pr={pr} empresa={empresa} f={f} emitido={emitido} />);
}
