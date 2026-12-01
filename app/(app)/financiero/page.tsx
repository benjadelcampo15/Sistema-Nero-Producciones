import Link from "next/link";
import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import {
  LIMITE_LISTADO,
  leerFiltros,
  obtenerCategorias,
  obtenerEventosResumidos,
  obtenerHistorico,
  obtenerSinFecha,
  obtenerTransacciones,
} from "@/lib/financiero/consultas";
import { formatoFecha, formatoPesos, hoy, periodosRapidos, colorResultado } from "@/lib/formato";
import { aniosParaElegir } from "@/lib/financiero/anio";
import { NOMBRE_ESTADO_MOVIMIENTO } from "@/lib/financiero/tipos";
import { AlternarEmpresa } from "@/components/empresa";
import { SinAcceso } from "../sin-acceso";
import { TablaMovimientos } from "@/components/tabla-movimientos";
import { Filtros, ProveedorFiltros, ZonaResultados } from "./filtros";

export default async function PaginaFinanciero({ searchParams }: PageProps<"/financiero">) {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "financiero", "ver")) return <SinAcceso />;
  const editable = puede(usuario, "financiero", "editar");

  const parametros = await searchParams;
  const filtros = leerFiltros(parametros);
  const historico = filtros.periodo === "historico";
  const [datos, categorias, eventos] = await Promise.all([
    historico ? obtenerHistorico(filtros) : Promise.all([obtenerTransacciones(filtros), obtenerSinFecha(filtros)]),
    obtenerCategorias({ incluirInactivas: true }),
    obtenerEventosResumidos(),
  ]);
  // Histórico: todos los movimientos (con fecha, listados hasta el límite, y sin fecha); los totales
  // salen de todos. Por período: como siempre, los sin fecha van aparte y no suman.
  const { transacciones, truncado, totales, sinFecha, desglose } = Array.isArray(datos)
    ? { ...datos[0], sinFecha: datos[1], desglose: null }
    : {
        transacciones: datos.conFecha.slice(0, LIMITE_LISTADO),
        truncado: datos.conFecha.length > LIMITE_LISTADO,
        totales: datos.totales,
        sinFecha: { transacciones: datos.sinFecha, totales: datos.totalesSinFecha },
        desglose: { conFecha: datos.totalesConFecha, sinFecha: datos.totalesSinFecha, cantidadSinFecha: datos.sinFecha.length },
      };

  const consulta = new URLSearchParams(
    Object.entries(filtros).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  ).toString();
  // Primero lo que ya pasó (más reciente arriba); lo de fecha futura va aparte, del más cercano al más lejano.
  const fechaHoy = hoy();
  const pasados = transacciones.filter((t) => t.fecha !== null && t.fecha <= fechaHoy);
  const proximos = transacciones.filter((t) => t.fecha !== null && t.fecha > fechaHoy).reverse();

  const volverA = `/financiero?${consulta}`;
  // Mismos filtros, otra empresa.
  const hrefEmpresa = (empresa: string) => {
    const p = new URLSearchParams(consulta);
    p.set("empresa", empresa);
    return `/financiero?${p}`;
  };

  // Con un estado filtrado, los números son los de ese estado; sin filtro, la caja real
  // grande y abajo el escenario con pendientes y proyectados.
  const principal = filtros.estado ? totales.total : totales.real;
  const etiqueta = filtros.estado ? NOMBRE_ESTADO_MOVIMIENTO[filtros.estado].toLowerCase() : "real";
  const escenario = filtros.estado ? null : totales.total;
  const clave = filtros.estado ? "total" : "real";
  const anioFiltro = filtros.anio === "sin" ? "sin año" : filtros.anio;
  const titulo = (t: string) => (anioFiltro ? `${t} ${anioFiltro}` : historico ? `${t} históricos` : t);
  // Año elegido y además un rango de fechas: se avisa (los sin fecha de ese año quedan afuera).
  const hrefEjercicio = (() => {
    const q = new URLSearchParams(consulta);
    q.delete("desde");
    q.delete("hasta");
    q.set("periodo", "historico");
    return `/financiero?${q}`;
  })();
  // En Histórico, cuánto viene de movimientos con fecha y cuánto de los sin fecha.
  const detalle = (k: "ingresos" | "egresos" | "resultado") =>
    desglose && desglose.cantidadSinFecha > 0
      ? `Con fecha ${formatoPesos(desglose.conFecha[clave][k])} · sin fecha ${formatoPesos(desglose.sinFecha[clave][k])}`
      : undefined;

  return (
    <ProveedorFiltros>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">Financiero</h1>
            <AlternarEmpresa actual={filtros.empresa} href={hrefEmpresa} />
          </div>
          <div className="flex flex-wrap gap-2">
            {editable && (
              <Link href="/financiero/categorias" className="boton-secundario">Categorías</Link>
            )}
            <a href={`/financiero/exportar?${consulta}`} className="boton-secundario">Exportar a Excel</a>
            {editable && (
              <Link href={`/financiero/nuevo?empresa=${filtros.empresa}&volver_a=${encodeURIComponent(volverA)}`} className="boton">
                + Nuevo movimiento
              </Link>
            )}
          </div>
        </div>

        <Filtros
          iniciales={{
            empresa: filtros.empresa,
            desde: filtros.desde,
            hasta: filtros.hasta,
            periodo: filtros.periodo ?? "",
            anio: filtros.anio ?? "",
            tipo: filtros.tipo ?? "",
            estado: filtros.estado ?? "",
            categoria: filtros.categoria ?? "",
            evento: filtros.evento ?? "",
            q: filtros.q ?? "",
          }}
          categorias={categorias}
          eventos={eventos}
          periodos={periodosRapidos()}
          anios={aniosParaElegir(new Date().getFullYear(), [filtros.anio && filtros.anio !== "sin" ? Number(filtros.anio) : null])}
        />

        <ZonaResultados>
          {filtros.anio && !historico && (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <strong>Año {anioFiltro}</strong> y además fechas del {formatoFecha(filtros.desde)} al {formatoFecha(filtros.hasta)}: se ven solo los movimientos de ese año
              dentro de esas fechas (los sin fecha quedan afuera).{" "}
              <Link href={hrefEjercicio} className="font-medium underline">Ver el ejercicio {anioFiltro} completo</Link>
            </p>
          )}
          {historico && (
            <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950">
              {anioFiltro ? (
                <>
                  <strong>{filtros.anio === "sin" ? "Sin año asignado:" : `Ejercicio ${anioFiltro}:`}</strong>{" "}
                  {filtros.anio === "sin" ? "movimientos que todavía no tienen año (asignáselo en la columna AÑO)" : `todos los movimientos con año ${anioFiltro}, con fecha y sin fecha`}
                  {sinFecha.transacciones.length > 0 ? ` (${sinFecha.transacciones.length} sin fecha)` : ""}. Respeta el estado y los demás filtros; las fechas no se modifican.
                </>
              ) : (
                <>
                  <strong>Histórico:</strong> todos los períodos desde el inicio, incluidos los movimientos sin fecha
                  {sinFecha.transacciones.length > 0 ? ` (${sinFecha.transacciones.length})` : ""}. Respeta el estado y los demás filtros. El Cashflow no cambia: ahí los sin fecha siguen sin entrar.
                </>
              )}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Total titulo={titulo("Ingresos")} etiqueta={etiqueta} valor={principal.ingresos} escenario={escenario?.ingresos} detalle={detalle("ingresos")} color="text-green-700" />
            <Total titulo={titulo("Egresos")} etiqueta={etiqueta} valor={principal.egresos} escenario={escenario?.egresos} detalle={detalle("egresos")} color="text-red-700" />
            <Total
              titulo={anioFiltro ? `Resultado ${anioFiltro}` : historico ? "Resultado histórico" : "Resultado"}
              etiqueta={etiqueta}
              valor={principal.resultado}
              escenario={escenario?.resultado}
              detalle={detalle("resultado")}
              color={colorResultado(principal.resultado)}
            />
          </div>

          {truncado && (
            <p className="alerta-error">
              {historico
                ? `Hay más de ${LIMITE_LISTADO} movimientos con fecha: la tabla muestra los ${LIMITE_LISTADO} más recientes, pero los totales históricos incluyen todos.`
                : `Hay más de ${LIMITE_LISTADO} movimientos en este período: se muestran los más recientes y los totales no están completos. Acotá las fechas.`}
            </p>
          )}

          <TablaMovimientos transacciones={pasados} editable={editable} volverA={volverA} categorias={categorias} eventos={eventos} mostrarAnio />
          <p className="text-xs text-stone-500">{pasados.length} movimientos</p>

          {proximos.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">
                Próximos <span className="text-sm font-normal text-stone-500">· con fecha posterior a hoy</span>
              </h2>
              <TablaMovimientos transacciones={proximos} editable={editable} volverA={volverA} categorias={categorias} eventos={eventos} mostrarAnio />
            </section>
          )}

          {sinFecha.transacciones.length > 0 && (
            <details className="space-y-3" open={historico}>
              <summary className="cursor-pointer text-lg font-semibold">
                Sin fecha ({sinFecha.transacciones.length}){" "}
                <span className="text-sm font-normal text-stone-500">
                  · {historico ? "incluidos en los totales históricos; no entran en el cashflow" : "no entran en los totales ni en el cashflow"} · ingresos{" "}
                  {formatoPesos(sinFecha.totales.total.ingresos)} · egresos{" "}
                  {formatoPesos(sinFecha.totales.total.egresos)}
                </span>
              </summary>
              <p className="text-sm text-stone-500">Tocá la fecha de cada uno para ponérsela cuando se sepa.</p>
              <TablaMovimientos transacciones={sinFecha.transacciones} editable={editable} volverA={volverA} categorias={categorias} eventos={eventos} mostrarAnio />
            </details>
          )}
        </ZonaResultados>
      </div>
    </ProveedorFiltros>
  );
}

function Total({
  titulo,
  etiqueta,
  valor,
  escenario,
  detalle,
  color,
}: {
  titulo: string;
  etiqueta: string;
  valor: number;
  escenario?: number;
  detalle?: string;
  color: string;
}) {
  return (
    <div className="tarjeta p-4">
      <p className="text-xs uppercase tracking-wide text-stone-500">{titulo} · {etiqueta}</p>
      <p className={`mt-1 font-mono text-xl font-semibold xl:text-2xl ${color}`}>{formatoPesos(valor)}</p>
      {escenario !== undefined && escenario !== valor && (
        <p className="mt-1 text-xs text-stone-500">
          Con pendientes y proyectados: <span className="font-mono">{formatoPesos(escenario)}</span>
        </p>
      )}
      {detalle && <p className="mt-1 text-xs text-stone-500">{detalle}</p>}
    </div>
  );
}
