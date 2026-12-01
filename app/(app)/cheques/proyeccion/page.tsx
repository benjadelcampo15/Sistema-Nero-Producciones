import Link from "next/link";
import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import { chequesEmitidos } from "@/lib/cheques/consultas";
import { ESTADOS_FILTRO, MESES, NOMBRE_FILTRO_ESTADO, calcularProyeccion, leerFiltrosProyeccion, nombreMes } from "@/lib/cheques/proyeccion";
import { diasEntre, nombreEstado } from "@/lib/cheques/tipos";
import { NOMBRE_EMPRESA, leerEmpresa } from "@/lib/empresas";
import { formatoFecha, formatoPesos, hoy } from "@/lib/formato";
import { AlternarEmpresa } from "@/components/empresa";
import { SinAcceso } from "../../sin-acceso";
import { PestanasCheques } from "../pestanas";
import { GraficoVencimientos } from "./grafico";

/**
 * Proyección mensual de cheques emitidos: cuánto hay comprometido para
 * debitarse cada mes (por fecha de vencimiento). Solo lee los cheques cargados:
 * no genera pagos ni movimientos en Financiero.
 */
export default async function PaginaProyeccionCheques({ searchParams }: PageProps<"/cheques/proyeccion">) {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "cheques", "ver")) return <SinAcceso />;
  const p = await searchParams;
  const empresa = leerEmpresa(p.empresa);
  const f = leerFiltrosProyeccion(p);
  const fechaHoy = hoy();
  const emitidos = await chequesEmitidos(empresa);
  const pr = calcularProyeccion(emitidos, f, fechaHoy);
  const ver = typeof p.ver === "string" && /^\d{4}-\d{2}$/.test(p.ver) ? p.ver : null;
  const detalle = ver ? (pr.porMes.get(ver) ?? []) : [];

  const consulta = (cambios: Record<string, string | number | undefined | null>) => {
    const q = new URLSearchParams({ empresa });
    const v = { anio: f.anio, mes: f.mes, banco: f.banco, estado: f.estado === "pendiente" ? undefined : f.estado, ver, ...cambios };
    for (const [k, x] of Object.entries(v)) if (x !== undefined && x !== null && x !== "") q.set(k, String(x));
    return q;
  };
  const href = (cambios: Record<string, string | number | undefined | null>) => `/cheques/proyeccion?${consulta(cambios)}`;
  const exportar = (tipo: "excel" | "pdf") => `/cheques/proyeccion/${tipo}?${consulta({ ver: null })}`;
  const pendientes = f.estado === "pendiente";
  const etiqueta = NOMBRE_FILTRO_ESTADO[f.estado].toLowerCase();
  const anios = [...new Set([...pr.anios, Number(fechaHoy.slice(0, 4)), ...(f.anio ? [f.anio] : [])])].sort((a, b) => a - b);

  const tarjetas: { titulo: string; cantidad: number; importe: number; nota: string; href?: string; alerta?: boolean }[] = [
    { titulo: "Total cheques pendientes", ...pr.indicadores.total, nota: "Emitidos, todavía sin debitar" },
    { titulo: "Vencen este mes", ...pr.indicadores.esteMes, nota: nombreMes(fechaHoy.slice(0, 7)), href: href({ ver: fechaHoy.slice(0, 7), estado: undefined, anio: undefined, mes: undefined }) },
    {
      titulo: "Vencen el próximo mes",
      ...pr.indicadores.proximoMes,
      nota: (() => {
        const [a, m] = fechaHoy.slice(0, 7).split("-").map(Number);
        return nombreMes(m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`);
      })(),
    },
    { titulo: "Cheques vencidos", ...pr.indicadores.vencidos, nota: "Fecha pasada y sin debitar", alerta: pr.indicadores.vencidos.cantidad > 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">Cheques</h1>
          <AlternarEmpresa actual={empresa} href={(e) => `/cheques/proyeccion?empresa=${e}`} />
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={exportar("excel")} className="boton-secundario">Exportar a Excel</a>
          <a href={exportar("pdf")} className="boton-secundario">Descargar PDF</a>
        </div>
      </div>

      <PestanasCheques actual="proyeccion" empresa={empresa} />

      <p className="text-sm text-stone-500">
        Cuánto hay comprometido en cheques emitidos de {NOMBRE_EMPRESA[empresa]} según su <strong>fecha de vencimiento</strong>. Se arma sola con los cheques cargados
        (pendientes de débito). Es informativo: no genera pagos ni movimientos en Financiero. Todos los cheques están en pesos.
      </p>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tarjetas.map((t) => {
          const contenido = (
            <>
              <p className="text-xs uppercase tracking-wide text-stone-500">{t.titulo}</p>
              <p className={`mt-1 break-all font-mono text-lg font-semibold xl:text-xl ${t.alerta ? "text-red-700" : ""}`}>{formatoPesos(t.importe)}</p>
              <p className="text-xs text-stone-500">{t.cantidad} cheque{t.cantidad === 1 ? "" : "s"} · {t.nota}</p>
            </>
          );
          const clase = `tarjeta p-4 ${t.alerta ? "border-red-300 bg-red-50" : ""}`;
          return t.href ? <a key={t.titulo} href={t.href} className={`${clase} hover:ring-1 hover:ring-stone-300`}>{contenido}</a> : <div key={t.titulo} className={clase}>{contenido}</div>;
        })}
      </div>

      <form className="tarjeta grid grid-cols-2 gap-2 p-3 text-sm sm:grid-cols-5">
        <input type="hidden" name="empresa" value={empresa} />
        <select name="anio" defaultValue={f.anio ?? ""} aria-label="Año" className="campo">
          <option value="">Año: todos</option>
          {anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select name="mes" defaultValue={f.mes ?? ""} aria-label="Mes" className="campo">
          <option value="">Mes: todos</option>
          {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select name="banco" defaultValue={f.banco ?? ""} aria-label="Banco" className="campo">
          <option value="">Banco: todos</option>
          {pr.bancos.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <select name="estado" defaultValue={f.estado} aria-label="Estado" className="campo">
          {ESTADOS_FILTRO.map((e) => <option key={e} value={e}>{NOMBRE_FILTRO_ESTADO[e]}</option>)}
        </select>
        <div className="flex gap-2">
          <button type="submit" className="boton flex-1 py-1.5 text-sm">Filtrar</button>
          {(f.anio || f.mes || f.banco || !pendientes) && <Link href={`/cheques/proyeccion?empresa=${empresa}`} className="boton-secundario py-1.5 text-sm">×</Link>}
        </div>
      </form>
      {!pendientes && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Estás viendo cheques <strong>{etiqueta}</strong>: el cuadro y el gráfico no son compromisos pendientes. Las tarjetas de arriba siempre muestran lo pendiente.
        </p>
      )}

      <section className="tarjeta space-y-4">
        <h2 className="font-semibold">
          Proyección mensual de cheques <span className="text-sm font-normal text-stone-500">({etiqueta}{f.banco ? ` · ${f.banco}` : ""} · tocá un mes para ver sus cheques)</span>
        </h2>
        {pr.meses.length === 0 ? (
          <p className="py-6 text-center text-sm text-stone-500">No hay cheques {etiqueta} con estos filtros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-3 py-2">Mes</th>
                  <th className="px-3 py-2 text-right">Cheques {pendientes ? "pendientes" : ""}</th>
                  <th className="px-3 py-2 text-right">Importe {pendientes ? "a pagar" : ""}</th>
                  {pendientes && <th className="px-3 py-2 text-right">Vencido sin debitar</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {pr.meses.map((m) => (
                  <tr key={m.clave} className={`${ver === m.clave ? "bg-amber-50" : "hover:bg-stone-50"} ${m.cantidad === 0 ? "text-stone-400" : ""}`}>
                    <td className="px-3 py-1.5">
                      {m.cantidad ? <a href={`${href({ ver: m.clave })}#detalle`} className="font-medium hover:underline">{m.nombre}</a> : m.nombre}
                      {m.destacado && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Mayor compromiso</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono">{m.cantidad}</td>
                    <td className={`px-3 py-1.5 text-right font-mono ${m.destacado ? "font-semibold text-amber-900" : ""}`}>{formatoPesos(m.importe)}</td>
                    {pendientes && <td className={`px-3 py-1.5 text-right font-mono ${m.importeVencido ? "font-semibold text-red-700" : "text-stone-400"}`}>{m.importeVencido ? `${formatoPesos(m.importeVencido)} (${m.vencidos})` : "—"}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-stone-300 font-semibold">
                <tr>
                  <td className="px-3 py-2">Total</td>
                  <td className="px-3 py-2 text-right font-mono">{pr.total.cantidad}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatoPesos(pr.total.importe)}</td>
                  {pendientes && <td className={`px-3 py-2 text-right font-mono ${pr.total.importeVencido ? "text-red-700" : "text-stone-400"}`}>{pr.total.importeVencido ? formatoPesos(pr.total.importeVencido) : "—"}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-stone-600" /> Importe del mes</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-700" /> Meses con más compromisos</span>
          {pendientes && <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-red-700" /> Vencido sin debitar</span>}
        </div>
        <GraficoVencimientos meses={pr.meses} elegido={ver} hrefMes={(clave) => `${href({ ver: clave })}#detalle`} />
      </section>

      {ver && (
        <section id="detalle" className="tarjeta scroll-mt-4 space-y-3 border-stone-900">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">
              Cheques de {nombreMes(ver)} <span className="text-sm font-normal text-stone-500">({etiqueta} · {detalle.length} · {formatoPesos(detalle.reduce((s, c) => s + c.monto, 0))})</span>
            </h2>
            <Link href={href({ ver: null })} scroll={false} className="text-sm underline">Cerrar</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-2 py-2">Vencimiento</th>
                  <th className="px-2 py-2">N° de cheque</th>
                  <th className="px-2 py-2">Banco</th>
                  <th className="px-2 py-2">Beneficiario / proveedor</th>
                  <th className="px-2 py-2 text-right">Importe</th>
                  <th className="px-2 py-2">Estado</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {detalle.map((c) => {
                  const vencido = pr.esVencido(c);
                  return (
                    <tr key={c.id} className={vencido ? "bg-red-50" : ""}>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        {formatoFecha(c.fecha_pago)}
                        {vencido && <span className="ml-1 rounded-full bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-800">Vencido hace {-diasEntre(fechaHoy, c.fecha_pago)} d</span>}
                      </td>
                      <td className="px-2 py-1.5 font-mono">{c.numero ?? "—"}{c.electronico ? <span className="ml-1 text-[11px] text-stone-500">eCheq</span> : null}</td>
                      <td className="px-2 py-1.5">{c.banco ?? "—"}</td>
                      <td className="px-2 py-1.5">{c.contraparte}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono font-medium">{formatoPesos(c.monto)}</td>
                      <td className="px-2 py-1.5"><span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs">{nombreEstado(c.tipo, c.estado)}</span></td>
                      <td className="px-2 py-1.5 text-right">
                        <Link href={`/cheques/emitidos?empresa=${empresa}&ver=${c.id}#cheque-${c.id}`} className="text-xs underline">Abrir</Link>
                      </td>
                    </tr>
                  );
                })}
                {!detalle.length && <tr><td colSpan={7} className="px-2 py-4 text-center text-stone-500">No hay cheques en este mes.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="tarjeta space-y-1">
        <h2 className="font-semibold">Sin fecha de vencimiento</h2>
        {pr.sinFecha.length === 0 ? (
          <p className="text-sm text-stone-500">Ningún cheque sin fecha: todos tienen vencimiento (es obligatorio al cargarlos).</p>
        ) : (
          <p className="text-sm">{pr.sinFecha.length} cheques sin vencimiento: no se asignan a ningún mes.</p>
        )}
      </section>
    </div>
  );
}
