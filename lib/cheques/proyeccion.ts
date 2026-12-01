import type { Cheque, EstadoCheque } from "./tipos";

/**
 * Proyección mensual de cheques EMITIDOS: cuánto vence (se debita) cada mes,
 * agrupado por fecha de vencimiento (fecha de pago), no de emisión. Es
 * informativa: sale de los cheques cargados y no genera pagos ni movimientos.
 * Lo pendiente es lo que está "Pendiente de débito"; lo debitado, rechazado o
 * anulado queda en el historial pero no suma como compromiso.
 */

export const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
export const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export type FiltroEstado = "pendiente" | "debitado" | "rechazado" | "anulado" | "todos";
export type FiltrosProyeccion = { anio?: number; mes?: number; banco?: string; estado: FiltroEstado };

export type MesProyeccion = {
  /** "2026-12" */
  clave: string;
  anio: number;
  mes: number;
  nombre: string;
  cantidad: number;
  importe: number;
  /** Pendientes con vencimiento ya pasado (siguen en su mes). */
  vencidos: number;
  importeVencido: number;
  destacado: boolean;
};

const sumar = (ns: number[]) => Math.round(ns.reduce((s, n) => s + Math.round(n * 100), 0)) / 100;
export const nombreMes = (clave: string) => `${MESES[Number(clave.slice(5, 7)) - 1]} ${clave.slice(0, 4)}`;
const siguienteMes = (clave: string) => {
  const [a, m] = clave.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};

export function calcularProyeccion(emitidos: Cheque[], f: FiltrosProyeccion, hoy: string) {
  const delBanco = emitidos.filter((c) => c.tipo === "emitido" && (!f.banco || (c.banco ?? "").trim().toLowerCase() === f.banco.toLowerCase()));
  const pendientes = delBanco.filter((c) => c.estado === "pendiente");
  const esteMes = hoy.slice(0, 7);
  const proximoMes = siguienteMes(esteMes);
  const vencido = (c: Cheque) => c.estado === "pendiente" && !!c.fecha_pago && c.fecha_pago < hoy;

  // Indicadores: siempre sobre lo pendiente de débito (con el banco elegido).
  const indicador = (lista: Cheque[]) => ({ cantidad: lista.length, importe: sumar(lista.map((c) => c.monto)) });
  const indicadores = {
    total: indicador(pendientes.filter((c) => c.fecha_pago)),
    esteMes: indicador(pendientes.filter((c) => c.fecha_pago?.startsWith(esteMes))),
    proximoMes: indicador(pendientes.filter((c) => c.fecha_pago?.startsWith(proximoMes))),
    vencidos: indicador(pendientes.filter(vencido)),
  };

  // Cuadro y gráfico: el estado elegido (por defecto, pendientes) y el período.
  const conEstado = f.estado === "todos" ? delBanco : delBanco.filter((c) => c.estado === f.estado);
  const sinFecha = conEstado.filter((c) => !c.fecha_pago);
  const elegidos = conEstado
    .filter((c) => c.fecha_pago && (!f.anio || Number(c.fecha_pago.slice(0, 4)) === f.anio) && (!f.mes || Number(c.fecha_pago.slice(5, 7)) === f.mes))
    .sort((a, b) => a.fecha_pago.localeCompare(b.fecha_pago) || (a.numero ?? "").localeCompare(b.numero ?? ""));

  const grupos = new Map<string, Cheque[]>();
  for (const c of elegidos) {
    const k = c.fecha_pago.slice(0, 7);
    grupos.set(k, [...(grupos.get(k) ?? []), c]);
  }
  // Meses seguidos entre el primero y el último (los vacíos en $ 0, para leer el gráfico sin saltos).
  const claves = [...grupos.keys()].sort();
  const todos: string[] = [];
  if (claves.length) {
    for (let k = claves[0]; k <= claves[claves.length - 1] && todos.length < 240; k = siguienteMes(k)) todos.push(k);
  }
  const meses: MesProyeccion[] = todos.map((clave) => {
    const lista = grupos.get(clave) ?? [];
    const venc = lista.filter(vencido);
    return {
      clave,
      anio: Number(clave.slice(0, 4)),
      mes: Number(clave.slice(5, 7)),
      nombre: nombreMes(clave),
      cantidad: lista.length,
      importe: sumar(lista.map((c) => c.monto)),
      vencidos: venc.length,
      importeVencido: sumar(venc.map((c) => c.monto)),
      destacado: false,
    };
  });
  // Los 3 meses con más compromisos (si hay más de uno con importe).
  const ranking = [...meses].filter((m) => m.importe > 0).sort((a, b) => b.importe - a.importe);
  if (ranking.length > 1) for (const m of ranking.slice(0, 3)) m.destacado = true;

  return {
    indicadores,
    meses,
    total: { cantidad: elegidos.length, importe: sumar(elegidos.map((c) => c.monto)), importeVencido: sumar(elegidos.filter(vencido).map((c) => c.monto)) },
    cheques: elegidos,
    porMes: grupos,
    sinFecha,
    bancos: [...new Set(emitidos.filter((c) => c.tipo === "emitido").map((c) => (c.banco ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")),
    anios: [...new Set(emitidos.filter((c) => c.tipo === "emitido" && c.fecha_pago).map((c) => Number(c.fecha_pago.slice(0, 4))))].sort((a, b) => a - b),
    esVencido: vencido,
  };
}
export type Proyeccion = ReturnType<typeof calcularProyeccion>;

export const NOMBRE_FILTRO_ESTADO: Record<FiltroEstado, string> = {
  pendiente: "Pendientes de débito",
  debitado: "Debitados",
  rechazado: "Rechazados",
  anulado: "Anulados",
  todos: "Todos los estados",
};

export const ESTADOS_FILTRO = Object.keys(NOMBRE_FILTRO_ESTADO) as FiltroEstado[];
export const esEstadoEmitido = (e: EstadoCheque) => ["pendiente", "debitado", "rechazado", "anulado"].includes(e);

/** Filtros desde la URL. Por defecto: pendientes de débito, todos los meses. */
export function leerFiltrosProyeccion(p: Record<string, string | string[] | undefined>): FiltrosProyeccion {
  const t = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const anio = Number(t("anio"));
  const mes = Number(t("mes"));
  const estado = ESTADOS_FILTRO.includes(t("estado") as FiltroEstado) ? (t("estado") as FiltroEstado) : "pendiente";
  return {
    anio: Number.isInteger(anio) && anio >= 1990 && anio <= 2100 ? anio : undefined,
    mes: Number.isInteger(mes) && mes >= 1 && mes <= 12 ? mes : undefined,
    banco: t("banco").trim().slice(0, 100) || undefined,
    estado,
  };
}
