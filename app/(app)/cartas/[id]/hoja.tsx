"use client";

import { ALTO, ANCHO, MARGEN, type Maquetado, type PaginaMaquetada, type Ref } from "@/lib/cartas/maquetar";
import type { DocumentoCarta } from "@/lib/cartas/tipos";

/** URL para ver una imagen de la carta en el navegador. */
export function urlRecurso(doc: DocumentoCarta, id: string) {
  const r = doc.recursos[id];
  if (!r) return null;
  return r.tipo === "plantilla" ? `/cartas/recursos/${r.archivo}` : `/cartas/archivo?ruta=${encodeURIComponent(r.ruta)}`;
}

export const mismaRef = (a: Ref | null | undefined, b: Ref | null | undefined) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

/** Tipografías de la carta (las mismas que se incrustan en el PDF). */
export function FuentesCarta() {
  return (
    <style>{`
      @font-face { font-family: "CartaTitulo"; src: url("/cartas/recursos/marcellus.ttf") format("truetype"); font-display: block; }
      @font-face { font-family: "CartaCuerpo"; src: url("/cartas/recursos/archivo-narrow.ttf") format("truetype"); font-display: block; }
    `}</style>
  );
}

/**
 * Una hoja de la carta, dibujada con la maquetación (las mismas posiciones que el PDF).
 * En el editor se puede tocar un elemento para editarlo y ver guías; en la vista previa, solo la carta.
 */
export function Hoja({
  doc,
  pagina,
  maquetado,
  seleccion,
  alElegir,
  guias,
  className = "",
}: {
  doc: DocumentoCarta;
  pagina: PaginaMaquetada;
  maquetado: Maquetado;
  seleccion?: Ref | null;
  alElegir?: (ref: Ref) => void;
  guias?: boolean;
  className?: string;
}) {
  const elegidos = seleccion ? pagina.elementos.filter((e) => mismaRef(e.ref, seleccion)) : [];
  return (
    <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} className={`block h-auto w-full ${className}`} role="img" aria-label="Carta" style={{ background: doc.colorFondo }}>
      {pagina.elementos.map((el, i) => {
        const tocar = alElegir && el.ref ? { onClick: () => alElegir(el.ref!), style: { cursor: "pointer" } } : {};
        if (el.tipo === "imagen") {
          const url = urlRecurso(doc, el.recurso);
          if (!url) return null;
          return <image key={i} href={url} x={el.x} y={el.y} width={el.ancho} height={el.alto} preserveAspectRatio="none" {...tocar} />;
        }
        return (
          <text
            key={i}
            x={el.x}
            y={el.y}
            fill={doc.colorTexto}
            fillOpacity={el.opacidad ?? 1}
            fontSize={el.tam}
            fontFamily={el.fuente === "titulo" ? "CartaTitulo" : "CartaCuerpo"}
            style={{ letterSpacing: `${el.espaciado}px`, fontKerning: "none", fontVariantLigatures: "none", whiteSpace: "pre", ...(tocar.style ?? {}) }}
            onClick={tocar.onClick}
          >
            {el.texto}
          </text>
        );
      })}

      {guias && (
        <g pointerEvents="none">
          {/* Margen de seguridad para imprimir */}
          <rect x={MARGEN} y={MARGEN} width={ANCHO - 2 * MARGEN} height={ALTO - 2 * MARGEN} fill="none" stroke="#0284c7" strokeWidth={1} strokeDasharray="6 4" />
          {/* Columnas */}
          {Object.values(maquetado.columnas).map((c, i) => (
            <rect key={i} x={c.x0} y={pagina.contenido.y0} width={c.x1 - c.x0} height={pagina.contenido.y1 - pagina.contenido.y0} fill="#0284c7" fillOpacity={0.04} stroke="#0284c7" strokeOpacity={0.5} strokeWidth={0.8} strokeDasharray="3 3" />
          ))}
          {/* Límite del contenido (arriba de los logos) */}
          <line x1={MARGEN} x2={ANCHO - MARGEN} y1={pagina.contenido.y1} y2={pagina.contenido.y1} stroke={pagina.desborde > 0.5 ? "#dc2626" : "#0284c7"} strokeWidth={1.2} strokeDasharray="8 4" />
          {pagina.pie && (
            <rect x={MARGEN + 26} y={pagina.pie.y0 - 4} width={ANCHO - 2 * (MARGEN + 26)} height={pagina.pie.y1 - pagina.pie.y0 + 8} fill="#7c3aed" fillOpacity={0.05} stroke="#7c3aed" strokeOpacity={0.6} strokeWidth={0.8} strokeDasharray="3 3" />
          )}
        </g>
      )}
      {pagina.desborde > 0.5 && (
        <rect x={0} y={pagina.contenido.y1} width={ANCHO} height={pagina.desborde} fill="#dc2626" fillOpacity={0.18} pointerEvents="none" />
      )}
      {elegidos.map((el, i) => {
        const [x, y, w, h] = el.tipo === "imagen" ? [el.x, el.y, el.ancho, el.alto] : [el.x, el.y - el.tam * 0.8, el.ancho, el.tam];
        return <rect key={`s${i}`} x={x - 4} y={y - 3} width={w + 8} height={h + 6} rx={3} fill="none" stroke="#f59e0b" strokeWidth={2} pointerEvents="none" />;
      })}
    </svg>
  );
}
