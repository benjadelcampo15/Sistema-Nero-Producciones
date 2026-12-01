import Link from "next/link";
import { PESTANAS } from "@/lib/cheques/tipos";
import type { Empresa } from "@/lib/empresas";

/** Pestañas de Cheques: Recibidos, Emitidos y la Proyección mensual de lo emitido. */
export function PestanasCheques({ actual, empresa }: { actual: string; empresa: Empresa }) {
  const items = [...PESTANAS.map((p) => ({ ruta: p.ruta, nombre: p.nombre })), { ruta: "proyeccion", nombre: "Proyección mensual" }];
  return (
    <nav className="flex flex-wrap gap-1 border-b border-stone-200">
      {items.map((p) => (
        <Link
          key={p.ruta}
          href={`/cheques/${p.ruta}?empresa=${empresa}`}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
            p.ruta === actual ? "border-stone-900 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900"
          }`}
        >
          {p.nombre}
        </Link>
      ))}
    </nav>
  );
}
