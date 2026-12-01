import { formatoPesos } from "@/lib/formato";
import { MESES_CORTOS, type MesProyeccion } from "@/lib/cheques/proyeccion";

/** "$1,2M", "$450k": importes cortos para el eje. */
function corto(n: number) {
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(a / 1e9).toFixed(1).replace(".", ",")}MM`;
  if (a >= 1e6) return `$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(".", ",")}M`;
  if (a >= 1e3) return `$${Math.round(a / 1e3)}k`;
  return `$${Math.round(a)}`;
}

function escala(max: number, marcas = 4) {
  const bruto = Math.max(max, 1) / marcas;
  const p = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= bruto) ?? bruto;
  const alto = Math.max(paso, Math.ceil(max / paso) * paso);
  const ticks: number[] = [];
  for (let v = 0; v <= alto + paso / 2; v += paso) ticks.push(v);
  return { alto, ticks };
}

/**
 * Barras por mes de vencimiento. Cada barra lleva a sus cheques; los meses con
 * más compromisos van destacados y la parte vencida (sin debitar) en rojo.
 */
export function GraficoVencimientos({ meses, elegido, hrefMes }: { meses: MesProyeccion[]; elegido: string | null; hrefMes: (clave: string) => string }) {
  if (!meses.length) return <p className="py-8 text-center text-sm text-stone-500">No hay cheques para graficar.</p>;
  const W = Math.max(640, meses.length * 52 + 70);
  const H = 260;
  const izq = 60;
  const abajo = 34;
  const arriba = 12;
  const e = escala(Math.max(...meses.map((m) => m.importe)));
  const y = (v: number) => arriba + (H - arriba - abajo) * (1 - v / e.alto);
  const ancho = (W - izq - 8) / meses.length;
  const barra = Math.min(40, ancho * 0.62);
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" style={{ minWidth: Math.min(W, 900) }} role="img" aria-label="Cheques a pagar por mes">
        {e.ticks.map((t) => (
          <g key={t}>
            <line x1={izq} x2={W - 8} y1={y(t)} y2={y(t)} stroke="#e7e5e4" />
            <text x={izq - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#78716c">{corto(t)}</text>
          </g>
        ))}
        {meses.map((m, i) => {
          const x = izq + i * ancho + (ancho - barra) / 2;
          const activo = elegido === m.clave;
          return (
            <a key={m.clave} href={hrefMes(m.clave)}>
              <title>{`${m.nombre}: ${formatoPesos(m.importe)} en ${m.cantidad} cheque${m.cantidad === 1 ? "" : "s"}${m.importeVencido ? ` (vencido sin debitar: ${formatoPesos(m.importeVencido)})` : ""}`}</title>
              <rect x={izq + i * ancho} y={arriba} width={ancho} height={H - arriba - abajo} fill={activo ? "#f5f5f4" : "transparent"} className="hover:fill-stone-100" />
              {m.importe > 0 && (
                <>
                  <rect x={x} y={y(m.importe)} width={barra} height={Math.max(1, y(0) - y(m.importe))} rx="3" fill={m.destacado ? "#b45309" : "#57534e"} opacity={activo || !elegido ? 1 : 0.55} />
                  {m.importeVencido > 0 && <rect x={x} y={y(m.importeVencido)} width={barra} height={Math.max(1, y(0) - y(m.importeVencido))} rx="3" fill="#b91c1c" />}
                  {m.destacado && <text x={x + barra / 2} y={y(m.importe) - 4} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#b45309">{corto(m.importe)}</text>}
                </>
              )}
              <text x={izq + i * ancho + ancho / 2} y={H - 18} textAnchor="middle" fontSize="11" fill={activo ? "#1c1917" : "#78716c"} fontWeight={activo ? 700 : 400}>{MESES_CORTOS[m.mes - 1]}</text>
              {(i === 0 || m.mes === 1) && <text x={izq + i * ancho + ancho / 2} y={H - 5} textAnchor="middle" fontSize="9.5" fill="#a8a29e">{m.anio}</text>}
            </a>
          );
        })}
      </svg>
    </div>
  );
}
