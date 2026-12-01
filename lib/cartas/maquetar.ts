import metricas from "./metricas.json";
import { textoPrecio, type Categoria, type DocumentoCarta } from "./tipos";

/**
 * Maquetación de la carta: calcula la posición exacta de cada texto e imagen
 * (en puntos, A3 vertical). La vista previa y el PDF dibujan exactamente esto,
 * así lo que se ve en pantalla es lo que sale impreso.
 *
 * Las medidas salen del PDF original de Isidris (Illustrator):
 * columnas, cabecera, separaciones, tamaños y espaciado entre letras.
 */

export const ANCHO = 841.89;
export const ALTO = 1190.55;
/** Margen de seguridad para imprimir (≈ 5 mm). */
export const MARGEN = 14.2;
const COLUMNAS = { izquierda: { x0: 31.8, x1: 391.4 }, derecha: { x0: 453.5, x1: 813.3 } } as const;

const M = {
  logoArriba: 60.1,
  logoAlCartaBase: 111.6,
  // "CARTA" y los títulos: Marcellus ajustada para igualar la altura y el ancho de la tipografía original.
  tamTitulo: 99.7,
  trackTitulo: 0.293,
  tituloAFila: 106.8,
  sinTituloAFila: 110,
  pagina2AFila: 88,
  tamEncabezado: 37.6,
  trackEncabezado: 0.16,
  encabezadoAProducto: 56,
  entreProductos: 28.8,
  productoAEncabezado: 62.7,
  entreFilas: 83.3,
  tamProducto: 15,
  trackProducto: 0.148,
  lineaNombre: 19,
  tamDescripcion: 10.5,
  trackDescripcion: 0.08,
  productoADescripcion: 15,
  lineaDescripcion: 14,
  separacionPrecio: 12,
  // Los precios del original terminan un poco antes del borde de la columna.
  margenPrecio: 4.2,
  pieAbajo: 1174.9,
  entreFilasLogos: 13.7,
  entreLogos: 22,
  tamInfo: 11,
  trackInfo: 0.12,
  lineaInfo: 17,
  infoALogos: 24,
  aireSobrePie: 28,
};

export type Fuente = "titulo" | "cuerpo";
export type Ref =
  | { tipo: "cabecera" }
  | { tipo: "titulo" }
  | { tipo: "categoria"; id: string }
  | { tipo: "producto"; categoria: string; id: string }
  | { tipo: "logo"; id: string }
  | { tipo: "texto"; id: string }
  | { tipo: "decoracion"; id: string };

export type ElementoTexto = {
  tipo: "texto";
  texto: string;
  /** Izquierda del texto y línea de base. */
  x: number;
  y: number;
  tam: number;
  fuente: Fuente;
  /** Espacio extra entre letras, en puntos. */
  espaciado: number;
  ancho: number;
  opacidad?: number;
  ref?: Ref;
};
export type ElementoImagen = { tipo: "imagen"; recurso: string; x: number; y: number; ancho: number; alto: number; ref?: Ref };
export type Elemento = ElementoTexto | ElementoImagen;

export type Aviso = { nivel: "error" | "aviso"; texto: string; ref?: Ref };

export type PaginaMaquetada = {
  elementos: Elemento[];
  /** Zona donde van productos y categorías (para las guías del editor). */
  contenido: { y0: number; y1: number };
  /** Zona de logos de sponsors. */
  pie: { y0: number; y1: number } | null;
  /** Cuánto falta (pt) para que entre todo; 0 si entra. */
  desborde: number;
};

export type Maquetado = { paginas: PaginaMaquetada[]; avisos: Aviso[]; columnas: typeof COLUMNAS };

type Metricas = { anchos: Record<string, number>; ascenso: number; descenso: number; mayuscula: number; defecto: number };
const MET = metricas as unknown as Record<Fuente, Metricas>;

/** Ancho de un texto en puntos (sin el espacio después de la última letra), igual en pantalla y en el PDF. */
export function medir(texto: string, fuente: Fuente, tam: number, espaciado: number) {
  const m = MET[fuente];
  let suma = 0;
  for (const c of texto) suma += m.anchos[c] ?? m.defecto;
  return suma * tam + espaciado * Math.max(0, [...texto].length - 1);
}

/** Corta un texto en líneas que entran en `ancho` (por palabras; si una palabra sola no entra, por letras). */
function cortar(texto: string, fuente: Fuente, tam: number, espaciado: number, ancho: number) {
  const lineas: string[] = [];
  let forzado = false;
  let actual = "";
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (medir(prueba, fuente, tam, espaciado) <= ancho) {
      actual = prueba;
      continue;
    }
    if (actual) lineas.push(actual);
    if (medir(palabra, fuente, tam, espaciado) <= ancho) {
      actual = palabra;
      continue;
    }
    // Palabra más ancha que la columna: se parte (y se avisa).
    forzado = true;
    let trozo = "";
    for (const c of palabra) {
      if (medir(trozo + c, fuente, tam, espaciado) > ancho && trozo) {
        lineas.push(trozo);
        trozo = c;
      } else trozo += c;
    }
    actual = trozo;
  }
  if (actual) lineas.push(actual);
  return { lineas: lineas.length ? lineas : [""], forzado };
}

const mayus = (doc: DocumentoCarta, t: string) => (doc.mayusculas ? t.toLocaleUpperCase("es-AR") : t);
const aMm = (pt: number) => (pt / 72) * 25.4;

/** Altura que ocupa una imagen con su proporción para un alto dado. */
function anchoDe(doc: DocumentoCarta, recurso: string, alto: number) {
  const r = doc.recursos[recurso];
  return r ? (alto * r.ancho) / r.alto : 0;
}

export function maquetar(doc: DocumentoCarta): Maquetado {
  const avisos: Aviso[] = [];
  const e = doc.escalaTexto;
  const i = doc.interlineado;
  const paginas: PaginaMaquetada[] = [];

  // ── Pie: logos de sponsors (filas desde abajo) y textos informativos ──
  const pieElementos: ElementoImagen[] = [];
  let pieArriba = M.pieAbajo;
  const filasLogos = ([2, 1] as const).map((fila) => doc.logos.filter((l) => l.visible && l.fila === fila && doc.recursos[l.recurso]));
  // Si solo hay logos en una fila, esa va abajo.
  let base = M.pieAbajo;
  let hayPie = false;
  for (const logos of filasLogos) {
    if (!logos.length) continue;
    hayPie = true;
    const disponible = ANCHO - 2 * (MARGEN + 26);
    let anchos = logos.map((l) => anchoDe(doc, l.recurso, l.alto));
    let total = anchos.reduce((s, a) => s + a, 0) + M.entreLogos * (logos.length - 1);
    let factor = 1;
    if (total > disponible) {
      factor = disponible / total;
      avisos.push({ nivel: "aviso", texto: `Los logos de la fila ${logos[0].fila} no entraban a lo ancho: se achicaron al ${Math.round(factor * 100)}%. Podés achicarlos o pasar alguno a la otra fila.` });
      anchos = anchos.map((a) => a * factor);
      total = disponible;
    }
    const altoFila = Math.max(...logos.map((l) => l.alto * factor));
    const centro = base - altoFila / 2;
    let x = (ANCHO - total) / 2;
    logos.forEach((l, k) => {
      const alto = l.alto * factor;
      pieElementos.push({ tipo: "imagen", recurso: l.recurso, x, y: centro - alto / 2, ancho: anchos[k], alto, ref: { tipo: "logo", id: l.id } });
      x += anchos[k] + M.entreLogos;
    });
    base = base - altoFila - M.entreFilasLogos;
    pieArriba = centro - altoFila / 2;
  }
  const pieZona = hayPie ? { y0: pieArriba, y1: M.pieAbajo } : null;

  const infos = doc.textos.filter((t) => t.visible && t.texto.trim());
  const infoElementos: ElementoTexto[] = [];
  let limiteContenido = (hayPie ? pieArriba : M.pieAbajo) - M.aireSobrePie;
  if (infos.length) {
    const tam = M.tamInfo * e;
    const esp = M.trackInfo * tam;
    let y = (hayPie ? pieArriba - M.infoALogos : M.pieAbajo - 4) - (infos.length - 1) * M.lineaInfo * i;
    const arribaInfo = y - tam;
    for (const t of infos) {
      const texto = mayus(doc, t.texto.trim());
      let ancho = medir(texto, "cuerpo", tam, esp);
      if (ancho > ANCHO - 2 * (MARGEN + 26)) {
        avisos.push({ nivel: "error", texto: `El texto informativo «${t.texto.slice(0, 30)}…» es demasiado largo para una línea: acortalo.`, ref: { tipo: "texto", id: t.id } });
        ancho = Math.min(ancho, ANCHO);
      }
      infoElementos.push({ tipo: "texto", texto, x: (ANCHO - ancho) / 2, y, tam, fuente: "cuerpo", espaciado: esp, ancho, ref: { tipo: "texto", id: t.id } });
      y += M.lineaInfo * i;
    }
    limiteContenido = arribaInfo - M.aireSobrePie;
  }

  const categoriasVisibles = doc.categorias.filter((c) => c.visible);
  for (const c of categoriasVisibles) {
    if (c.pagina === 2 && doc.paginas === 1) {
      avisos.push({ nivel: "error", texto: `«${c.nombre}» está en la página 2, pero la carta tiene una sola página: no se imprime. Pasala a la página 1 o agregá la segunda página.`, ref: { tipo: "categoria", id: c.id } });
    }
  }

  for (let numero = 1; numero <= doc.paginas; numero++) {
    const elementos: Elemento[] = [];
    const fondo = doc.fondo && doc.recursos[doc.fondo] ? doc.fondo : null;
    if (fondo) elementos.push({ tipo: "imagen", recurso: fondo, x: 0, y: 0, ancho: ANCHO, alto: ALTO });

    // ── Cabecera ──
    let arriba = M.logoArriba;
    const altoLogo = numero === 1 ? doc.altoLogoCabecera : Math.min(doc.altoLogoCabecera, 90);
    if (doc.logoCabecera && doc.recursos[doc.logoCabecera]) {
      const ancho = anchoDe(doc, doc.logoCabecera, altoLogo);
      elementos.push({ tipo: "imagen", recurso: doc.logoCabecera, x: (ANCHO - ancho) / 2, y: M.logoArriba, ancho, alto: altoLogo, ref: { tipo: "cabecera" } });
      arriba = M.logoArriba + altoLogo;
    }
    let filaY: number;
    if (numero === 1 && doc.mostrarTitulo && doc.titulo.trim()) {
      const texto = mayus(doc, doc.titulo.trim());
      const tam = M.tamTitulo;
      const esp = M.trackTitulo * tam;
      const ancho = medir(texto, "titulo", tam, esp);
      const y = arriba + M.logoAlCartaBase;
      if (ancho > ANCHO - 2 * MARGEN) avisos.push({ nivel: "error", texto: "El título es demasiado largo: acortalo.", ref: { tipo: "titulo" } });
      elementos.push({ tipo: "texto", texto, x: (ANCHO - ancho) / 2, y, tam, fuente: "titulo", espaciado: esp, ancho, ref: { tipo: "titulo" } });
      filaY = y + M.tituloAFila;
    } else {
      filaY = arriba + (numero === 1 ? M.sinTituloAFila : M.pagina2AFila);
    }
    const contenidoArriba = filaY - M.tamEncabezado * e;

    // ── Categorías: por filas; en cada fila, las dos columnas ──
    const deLaPagina = categoriasVisibles.filter((c) => c.pagina === numero);
    const filas: { izquierda: Categoria[]; derecha: Categoria[] }[] = [];
    // Cada columna arranca en la fila 0; "empieza fila nueva" pasa a la fila siguiente de su columna,
    // que queda alineada con la misma fila de la otra columna.
    const filaActual = { izquierda: 0, derecha: 0 };
    for (const c of deLaPagina) {
      if (c.nuevaFila) filaActual[c.columna]++;
      while (filas.length <= filaActual[c.columna]) filas.push({ izquierda: [], derecha: [] });
      filas[filaActual[c.columna]][c.columna].push(c);
    }

    let y = filaY;
    let fondoContenido = contenidoArriba;
    for (const fila of filas) {
      if (!fila.izquierda.length && !fila.derecha.length) continue;
      let finFila = y;
      for (const columna of ["izquierda", "derecha"] as const) {
        const col = COLUMNAS[columna];
        const anchoCol = col.x1 - col.x0;
        let yc = y;
        fila[columna].forEach((c, k) => {
          if (k > 0) yc += M.productoAEncabezado * i;
          // Encabezado centrado sobre la columna.
          const tamE = M.tamEncabezado * e;
          const espE = M.trackEncabezado * tamE;
          const nombre = mayus(doc, c.nombre.trim() || "Categoría");
          const anchoE = medir(nombre, "titulo", tamE, espE);
          if (anchoE > anchoCol) avisos.push({ nivel: "error", texto: `El nombre de la categoría «${c.nombre}» es más ancho que la columna: acortalo o achicá el texto.`, ref: { tipo: "categoria", id: c.id } });
          elementos.push({ tipo: "texto", texto: nombre, x: col.x0 + (anchoCol - anchoE) / 2, y: yc, tam: tamE, fuente: "titulo", espaciado: espE, ancho: anchoE, ref: { tipo: "categoria", id: c.id } });

          const productos = c.productos.filter((p) => p.visible);
          if (!productos.length) avisos.push({ nivel: "aviso", texto: `«${c.nombre}» no tiene productos visibles: se imprime solo el título.`, ref: { tipo: "categoria", id: c.id } });
          productos.forEach((p, j) => {
            yc += j === 0 ? M.encabezadoAProducto * i : M.entreProductos * i;
            const tam = M.tamProducto * e;
            const esp = M.trackProducto * tam;
            const ref: Ref = { tipo: "producto", categoria: c.id, id: p.id };
            let anchoPrecio = 0;
            if (p.precio !== null) {
              const precio = textoPrecio(p.precio);
              anchoPrecio = medir(precio, "cuerpo", tam, esp);
              elementos.push({ tipo: "texto", texto: precio, x: col.x1 - M.margenPrecio - anchoPrecio, y: yc, tam, fuente: "cuerpo", espaciado: esp, ancho: anchoPrecio, ref });
            }
            const disponible = anchoCol - (anchoPrecio ? anchoPrecio + M.margenPrecio + M.separacionPrecio : 0);
            const nombreP = mayus(doc, p.nombre.trim() || "Producto");
            const { lineas, forzado } = cortar(nombreP, "cuerpo", tam, esp, disponible);
            if (forzado) avisos.push({ nivel: "error", texto: `«${p.nombre}» tiene una palabra que no entra en la columna: se partió. Acortala.`, ref });
            else if (lineas.length > 1) avisos.push({ nivel: "aviso", texto: `«${p.nombre}» es largo y ocupa ${lineas.length} líneas.`, ref });
            lineas.forEach((l, k2) => {
              if (k2 > 0) yc += M.lineaNombre * i;
              elementos.push({ tipo: "texto", texto: l, x: col.x0, y: yc, tam, fuente: "cuerpo", espaciado: esp, ancho: medir(l, "cuerpo", tam, esp), ref });
            });
            if (p.descripcion.trim()) {
              const tamD = M.tamDescripcion * e;
              const espD = M.trackDescripcion * tamD;
              const d = cortar(p.descripcion.trim(), "cuerpo", tamD, espD, anchoCol - (anchoPrecio ? anchoPrecio + M.separacionPrecio : 0));
              d.lineas.forEach((l, k2) => {
                yc += k2 === 0 ? M.productoADescripcion * i : M.lineaDescripcion * i;
                elementos.push({ tipo: "texto", texto: l, x: col.x0, y: yc, tam: tamD, fuente: "cuerpo", espaciado: espD, ancho: medir(l, "cuerpo", tamD, espD), opacidad: 0.85, ref });
              });
            }
          });
          // Una categoría sin productos igual ocupa el lugar del título.
          if (!productos.length) yc += 4;
        });
        finFila = Math.max(finFila, yc);
      }
      fondoContenido = Math.max(fondoContenido, finFila + MET.cuerpo.descenso * M.tamProducto * e);
      y = finFila + M.entreFilas * i;
    }

    // Logos y textos del pie en todas las páginas.
    elementos.push(...pieElementos, ...infoElementos);

    // Imágenes decorativas (solo en la página 1).
    if (numero === 1) {
      for (const d of doc.decoraciones.filter((x) => x.visible && doc.recursos[x.recurso])) {
        const r = doc.recursos[d.recurso];
        const alto = (d.ancho * r.alto) / r.ancho;
        elementos.push({ tipo: "imagen", recurso: d.recurso, x: d.x, y: d.y, ancho: d.ancho, alto, ref: { tipo: "decoracion", id: d.id } });
        if (d.x < MARGEN || d.y < MARGEN || d.x + d.ancho > ANCHO - MARGEN || d.y + alto > ALTO - MARGEN) {
          avisos.push({ nivel: "aviso", texto: `La imagen «${d.nombre}» sale del margen de seguridad: puede quedar cortada al imprimir.`, ref: { tipo: "decoracion", id: d.id } });
        }
        const pisa = elementos.some(
          (x) => x.tipo === "texto" && x.x < d.x + d.ancho && x.x + x.ancho > d.x && x.y > d.y && x.y - x.tam < d.y + alto,
        );
        if (pisa) avisos.push({ nivel: "aviso", texto: `La imagen «${d.nombre}» queda encima de textos o precios: movela.`, ref: { tipo: "decoracion", id: d.id } });
      }
    }

    const desborde = Math.max(0, fondoContenido - limiteContenido);
    if (desborde > 0.5) {
      avisos.push({
        nivel: "error",
        texto: `${doc.paginas > 1 ? `La página ${numero}` : "La carta"} no entra: el contenido se pasa ${aMm(desborde).toFixed(0)} mm sobre ${hayPie ? "los logos" : "el margen de abajo"}. Usá «Ajustar para que entre», achicá el texto, quitá productos o agregá una segunda página.`,
      });
    }
    paginas.push({ elementos, contenido: { y0: contenidoArriba, y1: limiteContenido }, pie: pieZona, desborde });
  }

  if (doc.paginas === 2 && !categoriasVisibles.some((c) => c.pagina === 2)) {
    avisos.push({ nivel: "aviso", texto: "La página 2 está vacía: pasá alguna categoría a la página 2 o quitá la segunda página." });
  }
  return { paginas, avisos, columnas: COLUMNAS };
}

/**
 * Busca el interlineado y el tamaño de texto más cercanos a los actuales con
 * los que entra todo (primero junta las líneas, después achica el texto, sin
 * pasar de límites legibles). null si ni así entra.
 */
export function ajusteParaQueEntre(doc: DocumentoCarta): { interlineado: number; escalaTexto: number } | null {
  const entra = (d: DocumentoCarta) => maquetar(d).paginas.every((p) => p.desborde <= 0.5);
  for (let escala = doc.escalaTexto; escala >= 0.85 - 1e-9; escala = Math.round((escala - 0.025) * 1000) / 1000) {
    for (let inter = Math.min(doc.interlineado, 1); inter >= 0.78 - 1e-9; inter = Math.round((inter - 0.02) * 1000) / 1000) {
      if (entra({ ...doc, interlineado: inter, escalaTexto: escala })) return { interlineado: inter, escalaTexto: escala };
    }
  }
  return null;
}
