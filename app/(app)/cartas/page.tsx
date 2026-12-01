import Link from "next/link";
import { obtenerUsuario, puede } from "@/lib/auth/sesion";
import { eventosParaCarta, listarCartas } from "@/lib/cartas/consultas";
import { formatoFecha, formatoFechaHora } from "@/lib/formato";
import { SinAcceso } from "../sin-acceso";
import { NuevaCarta } from "./nueva";

/** Cartas / Menús: cartas imprimibles (A3) que se editan sin diseñador. */
export default async function PaginaCartas() {
  const usuario = await obtenerUsuario();
  if (!puede(usuario, "cartas", "ver")) return <SinAcceso />;
  const editable = puede(usuario, "cartas", "editar");
  const [cartas, eventos] = await Promise.all([listarCartas(), editable ? eventosParaCarta() : Promise.resolve([])]);
  const nombre = new Map(cartas.map((c) => [c.id, c.nombre]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Cartas / Menús</h1>
          <p className="text-sm text-stone-500">
            Cambiá precios, tragos, categorías y sponsors y descargá el PDF listo para imprimir (A3). Duplicá una carta para cada evento o fecha sin tocar la original.
          </p>
        </div>
        {editable && <NuevaCarta eventos={eventos} />}
      </div>

      {cartas.length === 0 ? (
        <p className="tarjeta text-center text-sm text-stone-500">
          {editable ? "Todavía no hay cartas. Creá la primera con “+ Nueva carta” (podés empezar desde la carta Isidris)." : "Todavía no hay cartas."}
        </p>
      ) : (
        <div className="tarjeta overflow-x-auto p-0">
          <table className="tabla-movil w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-3 py-2">Carta</th>
                <th className="px-3 py-2">Evento</th>
                <th className="px-3 py-2">Fecha</th>
                <th className="px-3 py-2 text-right">Productos</th>
                <th className="px-3 py-2">Última modificación</th>
                <th className="px-3 py-2">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {cartas.map((c) => (
                <tr key={c.id} className="hover:bg-stone-50">
                  <td className="px-3 py-2">
                    <Link href={`/cartas/${c.id}`} className="font-medium underline-offset-2 hover:underline">{c.nombre}</Link>
                    {c.origen_id && nombre.has(c.origen_id) && <span className="block text-xs text-stone-500">Copia de «{nombre.get(c.origen_id)}»</span>}
                  </td>
                  <td className="px-3 py-2">{c.evento ?? <span className="text-stone-400">—</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2">{c.fecha ? formatoFecha(c.fecha) : <span className="text-stone-400">—</span>}</td>
                  <td className="px-3 py-2 text-right">{c.productos}</td>
                  <td className="px-3 py-2 text-xs text-stone-500">
                    {formatoFechaHora(c.actualizado_en)}
                    {c.modificador && <span className="block">{c.modificador}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <a href={`/cartas/${c.id}/pdf`} className="whitespace-nowrap text-sm font-medium underline">Descargar</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
