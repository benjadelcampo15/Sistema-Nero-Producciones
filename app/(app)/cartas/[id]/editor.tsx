"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { duplicarCarta, eliminarCarta, guardarCarta, leerVersionCarta, subirImagenCarta } from "@/lib/cartas/acciones";
import { ajusteParaQueEntre, maquetar, type Ref } from "@/lib/cartas/maquetar";
import { nuevoId, textoPrecio, type CartaGuardada, type Categoria, type DocumentoCarta, type Logo, type Producto, type Recurso } from "@/lib/cartas/tipos";
import type { VersionCarta } from "@/lib/cartas/consultas";
import { formatoFecha, formatoFechaHora, parsearMonto } from "@/lib/formato";
import { useCambiosPendientes, useDatosDelServidor } from "@/lib/cambios-pendientes";
import { AvisoConflicto } from "@/components/aviso-conflicto";
import { FuentesCarta, Hoja, mismaRef, urlRecurso } from "./hoja";

type Evento = { id: string; nombre: string; fecha: string };
type Datos = { nombre: string; evento_id: string | null; fecha: string | null };
type Estado = { doc: DocumentoCarta; datos: Datos };
type Historial = { pasado: Estado[]; presente: Estado; futuro: Estado[]; clave: string | null; cuando: number };

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const estadoDe = (c: CartaGuardada): Estado => ({ doc: c.documento, datos: { nombre: c.nombre, evento_id: c.evento_id, fecha: c.fecha } });
const mm = (pt: number) => `${((pt / 72) * 25.4).toFixed(0)} mm`;

/**
 * Editor de una carta: lista de categorías y productos, logos y diseño a la
 * izquierda; la hoja real a la derecha (lo mismo que sale en el PDF).
 */
export function EditorCarta({ carta, versiones, eventos, editable }: { carta: CartaGuardada; versiones: VersionCarta[]; eventos: Evento[]; editable: boolean }) {
  const router = useRouter();
  const [h, setH] = useState<Historial>(() => ({ pasado: [], presente: estadoDe(carta), futuro: [], clave: null, cuando: 0 }));
  const [guardado, setGuardado] = useState<Estado>(() => estadoDe(carta));
  const [version, setVersion] = useState(carta.actualizado_en);
  const [conflicto, setConflicto] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [pestana, setPestana] = useState<"productos" | "logos" | "diseno" | "versiones">("productos");
  const [seleccion, setSeleccion] = useState<Ref | null>(null);
  const [guias, setGuias] = useState(true);
  const [paginaVista, setPaginaVista] = useState(0);
  const [vistaPrevia, setVistaPrevia] = useState(false);
  const [duplicando, setDuplicando] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const { doc, datos } = h.presente;
  const sinGuardar = !igual(h.presente, guardado);
  const m = useMemo(() => maquetar(doc), [doc]);
  const errores = m.avisos.filter((a) => a.nivel === "error");

  useDatosDelServidor(carta, sinGuardar, (c) => {
    setH({ pasado: [], presente: estadoDe(c), futuro: [], clave: null, cuando: 0 });
    setGuardado(estadoDe(c));
    setVersion(c.actualizado_en);
  });

  useEffect(() => {
    if (!sinGuardar) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sinGuardar]);

  /** Aplica un cambio. Con `clave`, los cambios seguidos del mismo campo (al escribir) se deshacen de una vez. */
  const cambiar = (fn: (d: DocumentoCarta) => DocumentoCarta, clave: string | null = null) =>
    setH((x) => {
      const doc2 = fn(x.presente.doc);
      if (doc2 === x.presente.doc) return x;
      const ahora = Date.now();
      const agrupar = clave !== null && clave === x.clave && ahora - x.cuando < 1500;
      return { pasado: agrupar ? x.pasado : [...x.pasado.slice(-99), x.presente], presente: { ...x.presente, doc: doc2 }, futuro: [], clave, cuando: ahora };
    });
  const cambiarDatos = (c: Partial<Datos>, clave: string) =>
    setH((x) => {
      const ahora = Date.now();
      const agrupar = clave === x.clave && ahora - x.cuando < 1500;
      return { pasado: agrupar ? x.pasado : [...x.pasado.slice(-99), x.presente], presente: { ...x.presente, datos: { ...x.presente.datos, ...c } }, futuro: [], clave, cuando: ahora };
    });
  const deshacer = () => setH((x) => (x.pasado.length ? { pasado: x.pasado.slice(0, -1), presente: x.pasado[x.pasado.length - 1], futuro: [x.presente, ...x.futuro], clave: null, cuando: 0 } : x));
  const rehacer = () => setH((x) => (x.futuro.length ? { pasado: [...x.pasado, x.presente], presente: x.futuro[0], futuro: x.futuro.slice(1), clave: null, cuando: 0 } : x));

  // Ctrl+Z / Ctrl+Y fuera de los campos de texto (adentro, deshace el propio campo).
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!(e.ctrlKey || e.metaKey) || t.closest("input, textarea, select")) return;
      if (e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); deshacer(); }
      if (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey)) { e.preventDefault(); rehacer(); }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  const guardar = (forzar = false, despues?: () => void) => {
    setMensaje(null);
    if (!datos.nombre.trim()) return setMensaje({ tipo: "error", texto: "Poné un nombre a la carta" });
    const enviado = h.presente;
    iniciar(async () => {
      const r = await guardarCarta(carta.id, enviado.datos, enviado.doc, version, forzar);
      setConflicto(!!r.conflicto);
      if (r.error) return setMensaje({ tipo: "error", texto: r.error });
      if (r.version) setVersion(r.version);
      setGuardado(enviado);
      setMensaje({ tipo: "ok", texto: "Carta guardada (quedó una versión nueva en el historial)" });
      despues?.();
    });
  };
  useCambiosPendientes(sinGuardar && editable, `Carta «${datos.nombre}»`, () => guardar());

  /** Descarga o impresión: siempre de la carta actual (si hay cambios, primero se guardan). */
  const conCartaGuardada = (accion: () => void) => {
    if (errores.length && !window.confirm(`La carta tiene ${errores.length} problema${errores.length === 1 ? "" : "s"} (ver avisos). ¿Descargar igual?`)) return;
    if (!sinGuardar) return accion();
    if (!editable) return accion();
    if (window.confirm("Tenés cambios sin guardar. Se guardan y después se descarga el PDF con la carta actualizada. ¿Seguir?")) guardar(false, accion);
  };
  const descargar = (tamano: "A3" | "A4") =>
    conCartaGuardada(() => {
      const a = document.createElement("a");
      a.href = `/cartas/${carta.id}/pdf${tamano === "A4" ? "?tamano=A4" : ""}`;
      a.download = "";
      a.click();
    });
  const imprimir = () => conCartaGuardada(() => window.open(`/cartas/${carta.id}/pdf?imprimir=1`, "_blank", "noopener"));

  /** Tocar algo en la hoja: se abre donde se edita. */
  const elegir = (ref: Ref) => {
    setSeleccion(ref);
    if (ref.tipo === "producto" || ref.tipo === "categoria") setPestana("productos");
    else if (ref.tipo === "logo" || ref.tipo === "decoracion" || ref.tipo === "texto") setPestana("logos");
    else setPestana("diseno");
    setTimeout(() => {
      const id = ref.tipo === "producto" ? `campo-${ref.id}` : ref.tipo === "categoria" ? `campo-${ref.id}` : ref.tipo === "logo" ? `logo-${ref.id}` : ref.tipo === "titulo" ? "campo-titulo" : null;
      const el = id ? document.getElementById(id) : null;
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      if (el instanceof HTMLInputElement) el.focus();
    });
  };

  const ajustar = () => {
    const a = ajusteParaQueEntre(doc);
    if (!a) return setMensaje({ tipo: "error", texto: "Ni juntando las líneas ni achicando el texto al mínimo legible entra: quitá productos o agregá una segunda página." });
    cambiar((d) => ({ ...d, ...a }));
    setMensaje({ tipo: "ok", texto: `Ajustado: texto al ${Math.round(a.escalaTexto * 100)}% e interlineado al ${Math.round(a.interlineado * 100)}%. Podés deshacerlo.` });
  };

  const pagina = m.paginas[Math.min(paginaVista, m.paginas.length - 1)];
  const desborde = m.paginas.some((p) => p.desborde > 0.5);

  return (
    <div className="space-y-4">
      <FuentesCarta />
      {/* Barra superior */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 basis-full sm:basis-0 sm:flex-1">
            <span className="text-xs text-stone-500">Carta</span>
            <input
              value={datos.nombre}
              disabled={!editable}
              onChange={(e) => cambiarDatos({ nombre: e.target.value }, "nombre")}
              maxLength={120}
              aria-label="Nombre de la carta"
              className="w-full rounded border border-transparent bg-transparent px-1 text-2xl font-semibold hover:border-stone-200 focus:border-stone-400 focus:bg-white focus:outline-none disabled:hover:border-transparent"
            />
          </label>
          <label className="text-sm">
            <span className="block text-xs text-stone-500">Evento</span>
            <select value={datos.evento_id ?? ""} disabled={!editable} onChange={(e) => cambiarDatos({ evento_id: e.target.value || null }, "evento")} className="campo py-1.5">
              <option value="">Sin evento</option>
              {eventos.map((e) => (
                <option key={e.id} value={e.id}>{e.nombre} · {formatoFecha(e.fecha)}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="block text-xs text-stone-500">Fecha</span>
            <input type="date" value={datos.fecha ?? ""} disabled={!editable} onChange={(e) => cambiarDatos({ fecha: e.target.value || null }, "fecha")} className="campo py-1.5" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <>
              <button type="button" onClick={() => guardar()} disabled={pendiente || !sinGuardar} className="boton">
                {pendiente ? "Guardando…" : sinGuardar ? "Guardar cambios" : "Guardado"}
              </button>
              <button type="button" onClick={deshacer} disabled={!h.pasado.length} className="boton-secundario" title="Deshacer (Ctrl+Z)">↶ Deshacer</button>
              <button type="button" onClick={rehacer} disabled={!h.futuro.length} className="boton-secundario" title="Rehacer (Ctrl+Y)">↷ Rehacer</button>
            </>
          )}
          <button type="button" onClick={() => setVistaPrevia(true)} className="boton-secundario">Vista previa</button>
          <button type="button" onClick={() => descargar("A3")} disabled={pendiente} className="boton-secundario">Descargar PDF (A3)</button>
          <button type="button" onClick={() => descargar("A4")} disabled={pendiente} className="boton-secundario" title="La misma carta, achicada a A4">PDF en A4</button>
          <button type="button" onClick={imprimir} disabled={pendiente} className="boton-secundario">Imprimir</button>
          {editable && (
            <button type="button" onClick={() => (sinGuardar ? setMensaje({ tipo: "error", texto: "Guardá los cambios antes de duplicar (la copia sale de lo guardado)" }) : setDuplicando(true))} className="boton-secundario">
              Duplicar carta
            </button>
          )}
        </div>
        <p className="text-xs text-stone-500">
          Última modificación: {formatoFechaHora(carta.actualizado_en)}{carta.modificador ? ` · ${carta.modificador}` : ""}. Descargar o imprimir no cambia nada: la carta sigue editable.
        </p>
      </div>

      {mensaje && <p className={mensaje.tipo === "ok" ? "rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800" : "alerta-error"}>{mensaje.texto}</p>}
      {conflicto && editable && (
        <AvisoConflicto
          pendiente={pendiente}
          alVerSuVersion={() => {
            setConflicto(false);
            setMensaje(null);
            setH((x) => ({ ...x, presente: guardado }));
            router.refresh();
          }}
          alGuardarIgual={() => guardar(true)}
        />
      )}
      {duplicando && <Duplicar cartaId={carta.id} datos={datos} eventos={eventos} alCerrar={() => setDuplicando(false)} />}

      {m.avisos.length > 0 && (
        <div className="space-y-1.5">
          {m.avisos.map((a, i) => (
            <p
              key={i}
              className={`flex flex-wrap items-center gap-2 rounded-md px-3 py-1.5 text-sm ${a.nivel === "error" ? "border border-red-300 bg-red-50 text-red-800" : "border border-amber-200 bg-amber-50 text-amber-900"}`}
            >
              <span>{a.nivel === "error" ? "⚠" : "ℹ"} {a.texto}</span>
              {a.ref && <button type="button" onClick={() => elegir(a.ref!)} className="text-xs font-medium underline">Ver</button>}
            </p>
          ))}
          {desborde && editable && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={ajustar} className="boton-secundario border-red-300 text-red-800">Ajustar para que entre</button>
              {doc.paginas === 1 && (
                <button type="button" onClick={() => cambiar((d) => ({ ...d, paginas: 2 }))} className="boton-secundario">Agregar segunda página</button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        {/* Panel de edición */}
        <div className="min-w-0 space-y-3">
          <a href="#hoja" className="block rounded-md bg-stone-900 px-3 py-2 text-center text-sm font-medium text-white lg:hidden">
            Ver cómo queda la hoja ↓
          </a>
          <div className="flex flex-wrap gap-1 rounded-lg bg-stone-100 p-1 text-sm">
            {([
              ["productos", "Productos"],
              ["logos", "Logos y textos"],
              ["diseno", "Diseño"],
              ["versiones", `Versiones (${versiones.length})`],
            ] as const).map(([k, t]) => (
              <button key={k} type="button" onClick={() => setPestana(k)} className={`flex-1 rounded-md px-2 py-1 font-medium ${pestana === k ? "bg-white shadow-sm" : "text-stone-600"}`}>
                {t}
              </button>
            ))}
          </div>
          {pestana === "productos" && <PanelProductos doc={doc} cambiar={cambiar} editable={editable} seleccion={seleccion} alElegir={setSeleccion} />}
          {pestana === "logos" && <PanelLogos doc={doc} cambiar={cambiar} editable={editable} seleccion={seleccion} setMensaje={setMensaje} />}
          {pestana === "diseno" && <PanelDiseno doc={doc} cambiar={cambiar} editable={editable} setMensaje={setMensaje} />}
          {pestana === "versiones" && (
            <PanelVersiones
              cartaId={carta.id}
              versiones={versiones}
              editable={editable}
              alCargar={(d, n) => {
                cambiar(() => d);
                setMensaje({ tipo: "ok", texto: `Cargaste la versión ${n}. Revisala y tocá «Guardar cambios» para que sea la actual (o deshacé).` });
              }}
            />
          )}
          {editable && (
            <div className="pt-4 text-right">
              <button
                type="button"
                onClick={() => window.confirm(`¿Eliminar la carta «${datos.nombre}»? Las demás cartas no cambian.`) && iniciar(async () => { const r = await eliminarCarta(carta.id); if (r?.error) setMensaje({ tipo: "error", texto: r.error }); })}
                className="text-sm text-red-700 underline"
              >
                Eliminar carta
              </button>
            </div>
          )}
        </div>

        {/* Hoja */}
        <div id="hoja" className="min-w-0 scroll-mt-4 lg:sticky lg:top-2 lg:self-start">
          <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-stone-600">
            {m.paginas.length > 1 &&
              m.paginas.map((_, i) => (
                <button key={i} type="button" onClick={() => setPaginaVista(i)} className={`rounded-full border px-2.5 py-0.5 ${paginaVista === i ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300"}`}>
                  Página {i + 1}
                </button>
              ))}
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={guias} onChange={(e) => setGuias(e.target.checked)} /> Guías y márgenes
            </label>
            <span>A3 vertical (297 × 420 mm) · tocá un texto o logo para editarlo</span>
          </div>
          <div className="mx-auto max-w-[min(100%,calc((100vh-6rem)*0.7071))] overflow-hidden rounded shadow-lg ring-1 ring-stone-300">
            <Hoja doc={doc} pagina={pagina} maquetado={m} seleccion={seleccion} alElegir={elegir} guias={guias} />
          </div>
        </div>
      </div>

      {vistaPrevia && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/90 p-4" role="dialog" aria-label="Vista previa de la carta" onClick={() => setVistaPrevia(false)}>
          <div className="mx-auto max-w-[min(100%,calc((100vh-5rem)*0.7071))] space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between text-sm text-white">
              <span>Vista previa: así sale impresa</span>
              <button type="button" onClick={() => setVistaPrevia(false)} className="rounded bg-white/15 px-3 py-1 font-medium hover:bg-white/25">Cerrar ✕</button>
            </div>
            {m.paginas.map((p, i) => (
              <div key={i} className="shadow-2xl">
                <Hoja doc={doc} pagina={p} maquetado={m} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

type Cambiar = (fn: (d: DocumentoCarta) => DocumentoCarta, clave?: string | null) => void;

/** Precio a la argentina: "12.000" → 12000. Vacío: sin precio. */
function CampoPrecio({ valor, alCambiar, disabled, etiqueta }: { valor: number | null; alCambiar: (n: number | null) => void; disabled?: boolean; etiqueta: string }) {
  const [texto, setTexto] = useState<string | null>(null);
  const mostrado = valor === null ? "" : new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(valor);
  const error = texto !== null && texto.trim() !== "" && parsearMonto(texto) === null;
  return (
    <span className={`flex items-center rounded border bg-white px-1.5 ${error ? "border-red-400" : "border-stone-300"} focus-within:border-stone-700`}>
      <span className="text-sm text-stone-400">$</span>
      <input
        value={texto ?? mostrado}
        disabled={disabled}
        inputMode="decimal"
        aria-label={etiqueta}
        placeholder="sin precio"
        onFocus={() => setTexto(mostrado)}
        onBlur={() => !error && setTexto(null)}
        onChange={(e) => {
          setTexto(e.target.value);
          if (!e.target.value.trim()) return alCambiar(null);
          const n = parsearMonto(e.target.value);
          if (n !== null) alCambiar(n);
        }}
        className="w-24 bg-transparent py-1 text-right font-mono text-sm outline-none placeholder:text-stone-300"
      />
    </span>
  );
}

function PanelProductos({ doc, cambiar, editable, seleccion, alElegir }: { doc: DocumentoCarta; cambiar: Cambiar; editable: boolean; seleccion: Ref | null; alElegir: (r: Ref) => void }) {
  const [arrastre, setArrastre] = useState<{ cat: string; id: string } | null>(null);
  const [destino, setDestino] = useState<string | null>(null);
  const [descripciones, setDescripciones] = useState<Set<string>>(new Set());

  const cambiarCategoria = (id: string, c: Partial<Categoria>, clave?: string) => cambiar((d) => ({ ...d, categorias: d.categorias.map((x) => (x.id === id ? { ...x, ...c } : x)) }), clave ?? null);
  const cambiarProducto = (cat: string, id: string, c: Partial<Producto>, clave?: string) =>
    cambiar((d) => ({ ...d, categorias: d.categorias.map((x) => (x.id === cat ? { ...x, productos: x.productos.map((p) => (p.id === id ? { ...p, ...c } : p)) } : x)) }), clave ?? null);
  const moverCategoria = (i: number, j: number) =>
    cambiar((d) => {
      if (j < 0 || j >= d.categorias.length) return d;
      const cs = [...d.categorias];
      const [x] = cs.splice(i, 1);
      cs.splice(j, 0, x);
      return { ...d, categorias: cs };
    });
  /** Mueve un producto a otra posición (de la misma u otra categoría). `antesDe` null: al final. */
  const moverProducto = (de: { cat: string; id: string }, aCat: string, antesDe: string | null) =>
    cambiar((d) => {
      const origen = d.categorias.find((c) => c.id === de.cat);
      const p = origen?.productos.find((x) => x.id === de.id);
      if (!p || (de.id === antesDe)) return d;
      const sin = d.categorias.map((c) => (c.id === de.cat ? { ...c, productos: c.productos.filter((x) => x.id !== de.id) } : c));
      return {
        ...d,
        categorias: sin.map((c) => {
          if (c.id !== aCat) return c;
          const ps = [...c.productos];
          const k = antesDe ? ps.findIndex((x) => x.id === antesDe) : -1;
          ps.splice(k < 0 ? ps.length : k, 0, p);
          return { ...c, productos: ps };
        }),
      };
    });
  const subirBajar = (cat: Categoria, i: number, j: number) => {
    if (j < 0 || j >= cat.productos.length) return;
    cambiar((d) => ({
      ...d,
      categorias: d.categorias.map((c) => {
        if (c.id !== cat.id) return c;
        const ps = [...c.productos];
        const [x] = ps.splice(i, 1);
        ps.splice(j, 0, x);
        return { ...c, productos: ps };
      }),
    }));
  };

  return (
    <div className="space-y-3">
      {doc.categorias.map((c, ci) => {
        const elegida = mismaRef(seleccion, { tipo: "categoria", id: c.id });
        return (
          <section
            key={c.id}
            className={`tarjeta space-y-2 p-3 ${c.visible ? "" : "opacity-60"} ${elegida ? "ring-2 ring-amber-400" : ""}`}
            onDragOver={(e) => {
              if (!arrastre) return;
              e.preventDefault();
              setDestino(`fin-${c.id}`);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (arrastre && destino === `fin-${c.id}`) moverProducto(arrastre, c.id, null);
              setArrastre(null);
              setDestino(null);
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={`campo-${c.id}`}
                value={c.nombre}
                disabled={!editable}
                onFocus={() => alElegir({ tipo: "categoria", id: c.id })}
                onChange={(e) => cambiarCategoria(c.id, { nombre: e.target.value }, `cat-${c.id}`)}
                maxLength={60}
                aria-label="Nombre de la categoría"
                className="min-w-0 flex-1 rounded border border-stone-300 px-2 py-1 font-semibold uppercase"
              />
              {editable && (
                <span className="flex gap-1">
                  <button type="button" onClick={() => moverCategoria(ci, ci - 1)} disabled={ci === 0} className="rounded border border-stone-300 px-1.5 text-sm disabled:opacity-30" title="Subir categoría">↑</button>
                  <button type="button" onClick={() => moverCategoria(ci, ci + 1)} disabled={ci === doc.categorias.length - 1} className="rounded border border-stone-300 px-1.5 text-sm disabled:opacity-30" title="Bajar categoría">↓</button>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
              <label className="flex items-center gap-1">
                Columna
                <select value={c.columna} disabled={!editable} onChange={(e) => cambiarCategoria(c.id, { columna: e.target.value as Categoria["columna"] })} className="rounded border border-stone-300 px-1 py-0.5">
                  <option value="izquierda">Izquierda</option>
                  <option value="derecha">Derecha</option>
                </select>
              </label>
              <label className="flex items-center gap-1" title="Queda a la misma altura que la otra columna (como SIN ALCOHOL y DEGUSTACIÓN)">
                <input type="checkbox" checked={c.nuevaFila} disabled={!editable} onChange={(e) => cambiarCategoria(c.id, { nuevaFila: e.target.checked })} /> Empieza fila nueva
              </label>
              {doc.paginas === 2 && (
                <label className="flex items-center gap-1">
                  Página
                  <select value={c.pagina} disabled={!editable} onChange={(e) => cambiarCategoria(c.id, { pagina: Number(e.target.value) as 1 | 2 })} className="rounded border border-stone-300 px-1 py-0.5">
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                  </select>
                </label>
              )}
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={c.visible} disabled={!editable} onChange={(e) => cambiarCategoria(c.id, { visible: e.target.checked })} /> Visible
              </label>
              {editable && (
                <button
                  type="button"
                  onClick={() => window.confirm(`¿Eliminar la categoría «${c.nombre}» y sus ${c.productos.length} productos? (Podés deshacerlo.)`) && cambiar((d) => ({ ...d, categorias: d.categorias.filter((x) => x.id !== c.id) }))}
                  className="ml-auto text-red-700 underline"
                >
                  Eliminar categoría
                </button>
              )}
            </div>

            <ul className="space-y-1">
              {c.productos.map((p, pi) => {
                const ref: Ref = { tipo: "producto", categoria: c.id, id: p.id };
                const activo = mismaRef(seleccion, ref);
                const conDescripcion = !!p.descripcion || descripciones.has(p.id);
                return (
                  <li
                    key={p.id}
                    draggable={editable}
                    onDragStart={(e) => {
                      setArrastre({ cat: c.id, id: p.id });
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      if (!arrastre) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setDestino(p.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (arrastre) moverProducto(arrastre, c.id, p.id);
                      setArrastre(null);
                      setDestino(null);
                    }}
                    onDragEnd={() => {
                      setArrastre(null);
                      setDestino(null);
                    }}
                    className={`rounded-md border px-1.5 py-1 ${activo ? "border-amber-400 bg-amber-50" : "border-stone-200"} ${p.visible ? "" : "opacity-50"} ${destino === p.id && arrastre?.id !== p.id ? "border-t-4 border-t-stone-700" : ""} ${arrastre?.id === p.id ? "opacity-40" : ""}`}
                  >
                    <div className="flex items-center gap-1.5">
                      {editable && <span className="cursor-grab select-none text-stone-400" title="Arrastrá para mover (también a otra categoría)" aria-hidden>⋮⋮</span>}
                      <input
                        id={`campo-${p.id}`}
                        value={p.nombre}
                        disabled={!editable}
                        onFocus={() => alElegir(ref)}
                        onChange={(e) => cambiarProducto(c.id, p.id, { nombre: e.target.value }, `nom-${p.id}`)}
                        maxLength={120}
                        aria-label="Nombre del producto"
                        className="min-w-0 flex-1 rounded border border-transparent px-1 py-1 text-sm uppercase hover:border-stone-200 focus:border-stone-500 focus:outline-none"
                      />
                      <CampoPrecio valor={p.precio} disabled={!editable} etiqueta={`Precio de ${p.nombre}`} alCambiar={(n) => cambiarProducto(c.id, p.id, { precio: n }, `pre-${p.id}`)} />
                    </div>
                    {editable && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-5 text-[11px] text-stone-500">
                        <label className="flex items-center gap-1">
                          <input type="checkbox" checked={p.visible} onChange={(e) => cambiarProducto(c.id, p.id, { visible: e.target.checked })} /> Visible
                        </label>
                        <button type="button" onClick={() => subirBajar(c, pi, pi - 1)} disabled={pi === 0} className="disabled:opacity-30" title="Subir">↑</button>
                        <button type="button" onClick={() => subirBajar(c, pi, pi + 1)} disabled={pi === c.productos.length - 1} className="disabled:opacity-30" title="Bajar">↓</button>
                        {!conDescripcion && (
                          <button type="button" onClick={() => setDescripciones((s) => new Set(s).add(p.id))} className="underline">+ descripción</button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            cambiar((d) => ({
                              ...d,
                              categorias: d.categorias.map((x) => (x.id === c.id ? { ...x, productos: x.productos.flatMap((y) => (y.id === p.id ? [y, { ...y, id: nuevoId("p") }] : [y])) } : x)),
                            }))
                          }
                          className="underline"
                        >
                          Duplicar
                        </button>
                        <select
                          value=""
                          onChange={(e) => e.target.value && moverProducto({ cat: c.id, id: p.id }, e.target.value, null)}
                          aria-label="Mover a otra categoría"
                          className="rounded border border-stone-200 bg-white px-1 py-0"
                        >
                          <option value="">Mover a…</option>
                          {doc.categorias.filter((x) => x.id !== c.id).map((x) => (
                            <option key={x.id} value={x.id}>{x.nombre}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => window.confirm(`¿Eliminar «${p.nombre}»${p.precio !== null ? ` (${textoPrecio(p.precio)})` : ""}? (Podés deshacerlo.)`) && cambiar((d) => ({ ...d, categorias: d.categorias.map((x) => (x.id === c.id ? { ...x, productos: x.productos.filter((y) => y.id !== p.id) } : x)) }))}
                          className="text-red-700 underline"
                        >
                          Eliminar
                        </button>
                      </div>
                    )}
                    {conDescripcion && (
                      <input
                        value={p.descripcion}
                        disabled={!editable}
                        onChange={(e) => cambiarProducto(c.id, p.id, { descripcion: e.target.value }, `desc-${p.id}`)}
                        maxLength={240}
                        placeholder="Descripción (se imprime chica, debajo del nombre)"
                        aria-label="Descripción"
                        className="mt-1 w-full rounded border border-stone-200 px-2 py-0.5 text-xs"
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            {editable && (
              <button
                type="button"
                onClick={() => {
                  const id = nuevoId("p");
                  cambiar((d) => ({ ...d, categorias: d.categorias.map((x) => (x.id === c.id ? { ...x, productos: [...x.productos, { id, nombre: "", descripcion: "", precio: null, visible: true }] } : x)) }));
                  setTimeout(() => document.getElementById(`campo-${id}`)?.focus());
                }}
                className={`w-full rounded-md border border-dashed px-2 py-1.5 text-sm font-medium ${destino === `fin-${c.id}` ? "border-stone-700 bg-stone-50" : "border-stone-300 text-stone-600 hover:bg-stone-50"}`}
              >
                + Agregar producto
              </button>
            )}
          </section>
        );
      })}
      {editable && (
        <button
          type="button"
          onClick={() => {
            const id = nuevoId("c");
            const izquierda = doc.categorias.filter((c) => c.columna === "izquierda").length;
            const derecha = doc.categorias.length - izquierda;
            cambiar((d) => ({
              ...d,
              categorias: [...d.categorias, { id, nombre: "NUEVA CATEGORÍA", columna: derecha < izquierda ? "derecha" : "izquierda", nuevaFila: false, pagina: 1, visible: true, productos: [] }],
            }));
            setTimeout(() => (document.getElementById(`campo-${id}`) as HTMLInputElement | null)?.select());
          }}
          className="boton-secundario w-full"
        >
          + Agregar categoría
        </button>
      )}
    </div>
  );
}

/** Sube una imagen (PNG, JPG o SVG; el SVG se convierte a PNG en alta resolución y se guarda también el original). */
async function subirImagen(archivo: File): Promise<{ error?: string; recurso?: Recurso }> {
  if (archivo.size > 10 * 1024 * 1024) return { error: "La imagen pesa más de 10 MB" };
  const form = new FormData();
  form.set("nombre", archivo.name);
  if (archivo.type === "image/svg+xml" || /\.svg$/i.test(archivo.name)) {
    const url = URL.createObjectURL(archivo);
    try {
      const img = new Image();
      await new Promise((ok, mal) => {
        img.onload = ok;
        img.onerror = mal;
        img.src = url;
      });
      const base = Math.max(img.naturalWidth || 300, 1);
      const alto0 = Math.max(img.naturalHeight || 150, 1);
      // Lado mayor a 2400 px: nítido impreso a cualquier tamaño razonable de logo.
      const factor = 2400 / Math.max(base, alto0);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(base * factor);
      canvas.height = Math.round(alto0 * factor);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const png = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
      if (!png) return { error: "No se pudo leer el SVG" };
      form.set("archivo", new File([png], "logo.png", { type: "image/png" }));
      form.set("original", archivo);
    } catch {
      return { error: "No se pudo leer el SVG" };
    } finally {
      URL.revokeObjectURL(url);
    }
  } else if (["image/png", "image/jpeg"].includes(archivo.type)) {
    form.set("archivo", archivo);
  } else {
    return { error: "Elegí una imagen PNG, JPG o SVG" };
  }
  return subirImagenCarta(form);
}

function BotonSubir({ texto, alSubir, setMensaje, className = "boton-secundario" }: { texto: string; alSubir: (id: string, r: Recurso) => void; setMensaje: (m: { tipo: "ok" | "error"; texto: string } | null) => void; className?: string }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  return (
    <>
      <input
        ref={entrada}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,.svg"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setSubiendo(true);
          const r = await subirImagen(f);
          setSubiendo(false);
          if (r.error || !r.recurso) return setMensaje({ tipo: "error", texto: r.error ?? "No se pudo subir la imagen" });
          alSubir(nuevoId("r"), r.recurso);
        }}
      />
      <button type="button" disabled={subiendo} onClick={() => entrada.current?.click()} className={className}>
        {subiendo ? "Subiendo…" : texto}
      </button>
    </>
  );
}

function Miniatura({ doc, recurso }: { doc: DocumentoCarta; recurso: string }) {
  const url = urlRecurso(doc, recurso);
  return (
    <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded border border-stone-200 p-1" style={{ background: doc.colorFondo }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada servida por la app */}
      {url && <img src={url} alt="" className="max-h-full max-w-full object-contain" />}
    </span>
  );
}

function PanelLogos({ doc, cambiar, editable, seleccion, setMensaje }: { doc: DocumentoCarta; cambiar: Cambiar; editable: boolean; seleccion: Ref | null; setMensaje: (m: { tipo: "ok" | "error"; texto: string } | null) => void }) {
  const cambiarLogo = (id: string, c: Partial<Logo>, clave?: string) => cambiar((d) => ({ ...d, logos: d.logos.map((l) => (l.id === id ? { ...l, ...c } : l)) }), clave ?? null);
  const moverLogo = (i: number, j: number) =>
    cambiar((d) => {
      if (j < 0 || j >= d.logos.length) return d;
      const ls = [...d.logos];
      const [x] = ls.splice(i, 1);
      ls.splice(j, 0, x);
      return { ...d, logos: ls };
    });
  return (
    <div className="space-y-3">
      <section className="tarjeta space-y-2 p-3">
        <h3 className="font-semibold">Logos de sponsors</h3>
        <p className="text-xs text-stone-500">
          Van centrados abajo de la carta, en una o dos filas, dentro de su zona (nunca encima de los precios). El tamaño es el alto de cada logo.
        </p>
        <ul className="space-y-2">
          {doc.logos.map((l, i) => {
            const r = doc.recursos[l.recurso];
            return (
              <li key={l.id} id={`logo-${l.id}`} className={`rounded-md border p-2 ${mismaRef(seleccion, { tipo: "logo", id: l.id }) ? "border-amber-400 bg-amber-50" : "border-stone-200"} ${l.visible ? "" : "opacity-60"}`}>
                <div className="flex items-center gap-2">
                  <Miniatura doc={doc} recurso={l.recurso} />
                  <input value={l.nombre} disabled={!editable} onChange={(e) => cambiarLogo(l.id, { nombre: e.target.value }, `logo-n-${l.id}`)} aria-label="Nombre del sponsor" className="min-w-0 flex-1 rounded border border-stone-200 px-2 py-1 text-sm" />
                  {editable && (
                    <span className="flex gap-1">
                      <button type="button" onClick={() => moverLogo(i, i - 1)} disabled={i === 0} className="rounded border border-stone-300 px-1.5 text-sm disabled:opacity-30" title="Antes">←</button>
                      <button type="button" onClick={() => moverLogo(i, i + 1)} disabled={i === doc.logos.length - 1} className="rounded border border-stone-300 px-1.5 text-sm disabled:opacity-30" title="Después">→</button>
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                  <label className="flex items-center gap-1">
                    Tamaño
                    <input type="range" min={6} max={100} step={0.5} value={l.alto} disabled={!editable} onChange={(e) => cambiarLogo(l.id, { alto: Number(e.target.value) }, `logo-a-${l.id}`)} />
                    <span className="w-12 font-mono">{mm(l.alto)}</span>
                  </label>
                  <label className="flex items-center gap-1">
                    Fila
                    <select value={l.fila} disabled={!editable} onChange={(e) => cambiarLogo(l.id, { fila: Number(e.target.value) as 1 | 2 })} className="rounded border border-stone-300 px-1 py-0.5">
                      <option value={1}>Arriba</option>
                      <option value={2}>Abajo</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={l.visible} disabled={!editable} onChange={(e) => cambiarLogo(l.id, { visible: e.target.checked })} /> Visible
                  </label>
                  {r?.tipo === "subido" && (
                    <a href={`/cartas/archivo?ruta=${encodeURIComponent(r.original)}`} className="underline" download>Original</a>
                  )}
                  {editable && (
                    <>
                      <BotonSubir
                        texto="Reemplazar"
                        className="underline"
                        setMensaje={setMensaje}
                        alSubir={(id, rec) => cambiar((d) => ({ ...d, recursos: { ...d.recursos, [id]: rec }, logos: d.logos.map((x) => (x.id === l.id ? { ...x, recurso: id, nombre: rec.tipo === "subido" ? rec.nombre.replace(/\.[a-z]+$/i, "") : x.nombre } : x)) }))}
                      />
                      <button type="button" onClick={() => window.confirm(`¿Quitar el logo «${l.nombre}»? (Podés deshacerlo.)`) && cambiar((d) => ({ ...d, logos: d.logos.filter((x) => x.id !== l.id) }))} className="text-red-700 underline">
                        Quitar
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {editable && (
          <BotonSubir
            texto="+ Agregar logo (PNG, JPG o SVG)"
            className="boton-secundario w-full"
            setMensaje={setMensaje}
            alSubir={(id, rec) => {
              // Alto inicial: uno razonable según la proporción (los anchos quedan parecidos).
              const prop = rec.ancho / rec.alto;
              const alto = Math.max(10, Math.min(45, 70 / prop));
              cambiar((d) => ({ ...d, recursos: { ...d.recursos, [id]: rec }, logos: [...d.logos, { id: nuevoId("l"), recurso: id, nombre: rec.tipo === "subido" ? rec.nombre.replace(/\.[a-z]+$/i, "") : "Logo", alto, fila: 2, visible: true }] }));
            }}
          />
        )}
      </section>

      <section className="tarjeta space-y-2 p-3">
        <h3 className="font-semibold">Textos informativos</h3>
        <p className="text-xs text-stone-500">Una línea centrada arriba de los logos (por ejemplo, «Precios en pesos argentinos»).</p>
        {doc.textos.map((t) => (
          <div key={t.id} className="flex items-center gap-2">
            <input value={t.texto} disabled={!editable} maxLength={200} onChange={(e) => cambiar((d) => ({ ...d, textos: d.textos.map((x) => (x.id === t.id ? { ...x, texto: e.target.value } : x)) }), `txt-${t.id}`)} className="campo py-1" aria-label="Texto informativo" />
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={t.visible} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, textos: d.textos.map((x) => (x.id === t.id ? { ...x, visible: e.target.checked } : x)) }))} /> Visible
            </label>
            {editable && <button type="button" onClick={() => window.confirm("¿Quitar este texto?") && cambiar((d) => ({ ...d, textos: d.textos.filter((x) => x.id !== t.id) }))} className="text-xs text-red-700 underline">Quitar</button>}
          </div>
        ))}
        {editable && doc.textos.length < 6 && (
          <button type="button" onClick={() => cambiar((d) => ({ ...d, textos: [...d.textos, { id: nuevoId("t"), texto: "", visible: true }] }))} className="boton-secundario w-full">
            + Agregar texto
          </button>
        )}
      </section>

      <section className="tarjeta space-y-2 p-3">
        <h3 className="font-semibold">Imágenes decorativas</h3>
        <p className="text-xs text-stone-500">Para sumar un elemento gráfico sin tocar la estructura de la carta. Se avisa si sale del margen o pisa textos.</p>
        {doc.decoraciones.map((d0) => (
          <div key={d0.id} className="rounded-md border border-stone-200 p-2 text-xs">
            <div className="flex items-center gap-2">
              <Miniatura doc={doc} recurso={d0.recurso} />
              <span className="min-w-0 flex-1 truncate">{d0.nombre}</span>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={d0.visible} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, decoraciones: d.decoraciones.map((x) => (x.id === d0.id ? { ...x, visible: e.target.checked } : x)) }))} /> Visible
              </label>
              {editable && <button type="button" onClick={() => window.confirm("¿Quitar la imagen?") && cambiar((d) => ({ ...d, decoraciones: d.decoraciones.filter((x) => x.id !== d0.id) }))} className="text-red-700 underline">Quitar</button>}
            </div>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {(["x", "y", "ancho"] as const).map((k) => (
                <label key={k} className="flex items-center gap-1">
                  {k === "x" ? "Izquierda" : k === "y" ? "Arriba" : "Ancho"}
                  <input
                    type="number"
                    min={0}
                    max={k === "y" ? 420 : 297}
                    step={1}
                    value={Math.round((d0[k] / 72) * 25.4)}
                    disabled={!editable}
                    onChange={(e) => cambiar((d) => ({ ...d, decoraciones: d.decoraciones.map((x) => (x.id === d0.id ? { ...x, [k]: Math.max(k === "ancho" ? 8 : 0, (Number(e.target.value) / 25.4) * 72) } : x)) }), `dec-${k}-${d0.id}`)}
                    className="w-14 rounded border border-stone-300 px-1"
                  />
                  mm
                </label>
              ))}
            </div>
          </div>
        ))}
        {editable && doc.decoraciones.length < 10 && (
          <BotonSubir
            texto="+ Agregar imagen"
            className="boton-secundario w-full"
            setMensaje={setMensaje}
            alSubir={(id, rec) => cambiar((d) => ({ ...d, recursos: { ...d.recursos, [id]: rec }, decoraciones: [...d.decoraciones, { id: nuevoId("d"), recurso: id, nombre: rec.tipo === "subido" ? rec.nombre : "Imagen", x: 40, y: 40, ancho: 80, visible: true }] }))}
          />
        )}
      </section>
    </div>
  );
}

function PanelDiseno({ doc, cambiar, editable, setMensaje }: { doc: DocumentoCarta; cambiar: Cambiar; editable: boolean; setMensaje: (m: { tipo: "ok" | "error"; texto: string } | null) => void }) {
  return (
    <div className="space-y-3">
      <section className="tarjeta space-y-3 p-3 text-sm">
        <h3 className="font-semibold">Cabecera</h3>
        <label className="block">
          <span className="etiqueta">Título</span>
          <div className="flex items-center gap-2">
            <input id="campo-titulo" value={doc.titulo} disabled={!editable} maxLength={40} onChange={(e) => cambiar((d) => ({ ...d, titulo: e.target.value }), "titulo")} className="campo py-1" />
            <label className="flex shrink-0 items-center gap-1 text-xs">
              <input type="checkbox" checked={doc.mostrarTitulo} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, mostrarTitulo: e.target.checked }))} /> Mostrar
            </label>
          </div>
        </label>
        <div className="flex items-center gap-2">
          {doc.logoCabecera && <Miniatura doc={doc} recurso={doc.logoCabecera} />}
          <label className="flex flex-1 items-center gap-1 text-xs">
            Tamaño del logo
            <input type="range" min={40} max={220} step={1} value={doc.altoLogoCabecera} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, altoLogoCabecera: Number(e.target.value) }), "alto-cab")} />
            <span className="font-mono">{mm(doc.altoLogoCabecera)}</span>
          </label>
        </div>
        {editable && (
          <BotonSubir texto="Cambiar logo de la cabecera" setMensaje={setMensaje} alSubir={(id, rec) => cambiar((d) => ({ ...d, recursos: { ...d.recursos, [id]: rec }, logoCabecera: id }))} />
        )}
      </section>

      <section className="tarjeta space-y-3 p-3 text-sm">
        <h3 className="font-semibold">Texto y espacio</h3>
        <label className="flex items-center gap-2 text-xs">
          Tamaño del texto
          <input type="range" min={0.75} max={1.15} step={0.025} value={doc.escalaTexto} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, escalaTexto: Number(e.target.value) }), "escala")} className="flex-1" />
          <span className="w-10 font-mono">{Math.round(doc.escalaTexto * 100)}%</span>
        </label>
        <label className="flex items-center gap-2 text-xs">
          Espacio entre líneas
          <input type="range" min={0.7} max={1.3} step={0.02} value={doc.interlineado} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, interlineado: Number(e.target.value) }), "inter")} className="flex-1" />
          <span className="w-10 font-mono">{Math.round(doc.interlineado * 100)}%</span>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={doc.mayusculas} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, mayusculas: e.target.checked }))} /> Todo en mayúsculas (como el original)
        </label>
        <label className="flex items-center gap-2 text-xs">
          Páginas
          <select value={doc.paginas} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, paginas: Number(e.target.value) as 1 | 2 }))} className="rounded border border-stone-300 px-1 py-0.5">
            <option value={1}>1 (A3)</option>
            <option value={2}>2 (A3 cada una)</option>
          </select>
        </label>
        {editable && (doc.escalaTexto !== 1 || doc.interlineado !== 1) && (
          <button type="button" onClick={() => cambiar((d) => ({ ...d, escalaTexto: 1, interlineado: 1 }))} className="text-xs underline">
            Volver al tamaño y espacio del original
          </button>
        )}
      </section>

      <section className="tarjeta space-y-3 p-3 text-sm">
        <h3 className="font-semibold">Colores y fondo</h3>
        <label className="flex items-center gap-2 text-xs">
          Color del texto
          <input type="color" value={doc.colorTexto} disabled={!editable} onChange={(e) => cambiar((d) => ({ ...d, colorTexto: e.target.value }), "color-t")} />
          {doc.colorTexto !== "#293324" && editable && <button type="button" onClick={() => cambiar((d) => ({ ...d, colorTexto: "#293324" }))} className="underline">Verde original</button>}
        </label>
        <div className="flex items-center gap-2">
          {doc.fondo && <Miniatura doc={doc} recurso={doc.fondo} />}
          <label className="flex items-center gap-1 text-xs">
            <input type="checkbox" checked={!!doc.fondo} disabled={!editable || !Object.keys(doc.recursos).length} onChange={(e) => cambiar((d) => ({ ...d, fondo: e.target.checked ? (d.recursos.fondo ? "fondo" : null) : null }))} /> Fondo de papel con textura
          </label>
        </div>
        {editable && <BotonSubir texto="Cambiar imagen de fondo" setMensaje={setMensaje} alSubir={(id, rec) => cambiar((d) => ({ ...d, recursos: { ...d.recursos, [id]: rec }, fondo: id }))} />}
        <p className="text-xs text-stone-500">La imagen de fondo cubre toda la hoja (A3: 297 × 420 mm). Para imprimir bien, mejor de 2400 × 3400 px o más.</p>
      </section>
    </div>
  );
}

function PanelVersiones({ cartaId, versiones, editable, alCargar }: { cartaId: string; versiones: VersionCarta[]; editable: boolean; alCargar: (d: DocumentoCarta, n: number) => void }) {
  const [cargando, setCargando] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="tarjeta space-y-2 p-3 text-sm">
      <h3 className="font-semibold">Versiones guardadas</h3>
      <p className="text-xs text-stone-500">Cada vez que se guarda queda una versión. Cargar una anterior no borra nada: queda en el editor y se guarda como una versión nueva.</p>
      {error && <p className="alerta-error">{error}</p>}
      <ul className="divide-y divide-stone-100">
        {versiones.map((v) => (
          <li key={v.numero} className="flex items-center justify-between gap-2 py-1.5">
            <span>
              <span className="font-medium">Versión {v.numero}</span>
              {v.nota && <span className="text-stone-600"> · {v.nota}</span>}
              <span className="block text-xs text-stone-500">{formatoFechaHora(v.creado_en)}{v.usuario ? ` · ${v.usuario}` : ""}</span>
            </span>
            {editable && v.numero !== versiones[0]?.numero && (
              <button
                type="button"
                disabled={cargando !== null}
                onClick={async () => {
                  setCargando(v.numero);
                  setError(null);
                  const r = await leerVersionCarta(cartaId, v.numero);
                  setCargando(null);
                  if (r.documento) alCargar(r.documento, v.numero);
                  else setError(r.error ?? "No se pudo cargar");
                }}
                className="boton-secundario shrink-0 py-1 text-xs"
              >
                {cargando === v.numero ? "Cargando…" : "Cargar esta versión"}
              </button>
            )}
            {v.numero === versiones[0]?.numero && <span className="text-xs text-stone-400">Actual</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Duplicar({ cartaId, datos, eventos, alCerrar }: { cartaId: string; datos: Datos; eventos: Evento[]; alCerrar: () => void }) {
  const [nombre, setNombre] = useState(`${datos.nombre} (copia)`);
  const [evento, setEvento] = useState("");
  const [fecha, setFecha] = useState("");
  const [clave] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await duplicarCarta(cartaId, { nombre, evento_id: evento || null, fecha: fecha || null }, clave);
          if (r?.error) setError(r.error);
        });
      }}
      className="tarjeta space-y-3 border-stone-400 p-4 sm:max-w-xl"
    >
      <h2 className="font-semibold">Duplicar carta</h2>
      <p className="text-xs text-stone-500">Se crea una carta nueva con todo lo guardado (productos, precios, logos). La original no cambia.</p>
      <label className="block">
        <span className="etiqueta">Nombre de la copia</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={120} className="campo" autoFocus />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="etiqueta">Evento</span>
          <select value={evento} onChange={(e) => setEvento(e.target.value)} className="campo">
            <option value="">Sin evento</option>
            {eventos.map((x) => (
              <option key={x.id} value={x.id}>{x.nombre} · {formatoFecha(x.fecha)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="etiqueta">Fecha</span>
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="campo" />
        </label>
      </div>
      {error && <p className="alerta-error">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pendiente} className="boton">{pendiente ? "Duplicando…" : "Duplicar y abrir la copia"}</button>
        <button type="button" onClick={alCerrar} className="boton-secundario">Cancelar</button>
      </div>
    </form>
  );
}
