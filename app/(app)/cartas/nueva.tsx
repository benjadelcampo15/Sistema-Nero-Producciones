"use client";

import { useActionState, useState } from "react";
import { crearCarta, type EstadoNuevaCarta } from "@/lib/cartas/acciones";
import { formatoFecha } from "@/lib/formato";

/** "+ Nueva carta": desde la plantilla Isidris (con sus productos) o con el mismo diseño en blanco. */
export function NuevaCarta({ eventos }: { eventos: { id: string; nombre: string; fecha: string }[] }) {
  const [abierto, setAbierto] = useState(false);
  const [clave] = useState(() => crypto.randomUUID());
  const [estado, accion, pendiente] = useActionState<EstadoNuevaCarta, FormData>(crearCarta, {});
  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="boton">
        + Nueva carta
      </button>
    );
  }
  return (
    <form action={accion} className="tarjeta w-full space-y-3 p-4 sm:max-w-xl">
      <input type="hidden" name="clave" value={clave} />
      <h2 className="font-semibold">Nueva carta</h2>
      <label className="block">
        <span className="etiqueta">Nombre</span>
        <input name="nombre" required maxLength={120} placeholder="Ej.: Isidris 06/12" className="campo" autoFocus />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="etiqueta">Evento <span className="font-normal text-stone-400">(opcional)</span></span>
          <select name="evento_id" className="campo" defaultValue="">
            <option value="">Sin evento</option>
            {eventos.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre} · {formatoFecha(e.fecha)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="etiqueta">Fecha <span className="font-normal text-stone-400">(opcional)</span></span>
          <input type="date" name="fecha" className="campo" />
        </label>
      </div>
      <fieldset className="space-y-1 text-sm">
        <legend className="etiqueta">Empezar desde</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="desde" value="plantilla" defaultChecked /> Carta Isidris (con los tragos, precios y sponsors del PDF original)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="desde" value="blanco" /> Mismo diseño, sin productos
        </label>
      </fieldset>
      {estado.error && <p className="alerta-error">{estado.error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pendiente} className="boton">{pendiente ? "Creando…" : "Crear y editar"}</button>
        <button type="button" onClick={() => setAbierto(false)} className="boton-secundario">Cancelar</button>
      </div>
    </form>
  );
}
