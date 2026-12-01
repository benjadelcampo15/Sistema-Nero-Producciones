/**
 * Año de imputación de un movimiento (el ejercicio al que corresponde).
 *   "auto": sale de la fecha (sin fecha → sin asignar).
 *   "sin":  sin asignar a propósito.
 *   "2025": elegido a mano (no cambia si después cambia la fecha).
 */
export type ValorAnio = "auto" | "sin" | `${number}`;

export const ANIO_MINIMO = 1990;
export const ANIO_MAXIMO = 2100;

/** Lo que se guarda en la base para cada opción. */
export function filaAnio(valor: string): { anio_manual: boolean; anio?: number | null } | null {
  if (valor === "auto") return { anio_manual: false };
  if (valor === "sin") return { anio_manual: true, anio: null };
  const n = Number(valor);
  if (!Number.isInteger(n) || n < ANIO_MINIMO || n > ANIO_MAXIMO) return null;
  return { anio_manual: true, anio: n };
}

/** La opción que corresponde a un movimiento guardado. */
export const valorAnio = (t: { anio: number | null; anio_manual: boolean }): ValorAnio => (!t.anio_manual ? "auto" : t.anio === null ? "sin" : `${t.anio}`);

/** Años para elegir: desde 2020 hasta dos después del actual, más el que ya tenga el movimiento. */
export function aniosParaElegir(actual: number, extra: (number | null)[] = []) {
  const set = new Set<number>();
  for (let a = Math.min(2020, actual - 3); a <= actual + 2; a++) set.add(a);
  for (const e of extra) if (e) set.add(e);
  return [...set].sort((a, b) => a - b);
}
