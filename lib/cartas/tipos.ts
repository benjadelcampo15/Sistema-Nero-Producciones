import { z } from "zod";

/**
 * Cartas / Menús. Una carta es un documento: categorías con productos y precios,
 * logos de sponsors, imágenes y ajustes de estilo. La maquetación (`maquetar.ts`)
 * calcula dónde va cada cosa, y con eso se dibujan la vista previa y el PDF.
 */

/** Imagen usada en la carta: de la plantilla (viene con Planix) o subida por el usuario. */
export const esquemaRecurso = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("plantilla"), archivo: z.string().regex(/^[a-z0-9-]+\.(png|jpg)$/), ancho: z.number().positive(), alto: z.number().positive() }),
  z.object({
    tipo: z.literal("subido"),
    /** Archivo que se dibuja (PNG o JPG). */
    ruta: z.string().regex(/^subidos\/[0-9a-f-]{36}\.(png|jpg)$/),
    /** Archivo tal como se subió (por ejemplo, el SVG original). */
    original: z.string().regex(/^subidos\/[0-9a-f-]{36}\.(png|jpg|svg)$/),
    nombre: z.string().max(200),
    ancho: z.number().positive(),
    alto: z.number().positive(),
  }),
]);
export type Recurso = z.infer<typeof esquemaRecurso>;

const id = z.string().regex(/^[\w-]{1,40}$/);
const texto = (max: number) => z.string().max(max);

export const esquemaProducto = z.object({
  id,
  nombre: texto(120),
  descripcion: texto(240),
  /** null: sin precio (se muestra solo el nombre). */
  precio: z.number().min(0).max(1e10).nullable(),
  visible: z.boolean(),
});
export type Producto = z.infer<typeof esquemaProducto>;

export const esquemaCategoria = z.object({
  id,
  nombre: texto(60),
  columna: z.enum(["izquierda", "derecha"]),
  /** Empieza una fila nueva: queda a la misma altura que la otra columna (como SIN ALCOHOL y DEGUSTACIÓN). */
  nuevaFila: z.boolean(),
  pagina: z.union([z.literal(1), z.literal(2)]),
  visible: z.boolean(),
  productos: z.array(esquemaProducto).max(80),
});
export type Categoria = z.infer<typeof esquemaCategoria>;

export const esquemaLogo = z.object({
  id,
  recurso: id,
  nombre: texto(80),
  /** Alto en puntos (1 pt = 0,35 mm). */
  alto: z.number().min(6).max(140),
  fila: z.union([z.literal(1), z.literal(2)]),
  visible: z.boolean(),
});
export type Logo = z.infer<typeof esquemaLogo>;

export const esquemaDecoracion = z.object({
  id,
  recurso: id,
  nombre: texto(80),
  /** Posición y ancho en puntos, dentro de la hoja. */
  x: z.number().min(0).max(842),
  y: z.number().min(0).max(1191),
  ancho: z.number().min(8).max(842),
  visible: z.boolean(),
});
export type Decoracion = z.infer<typeof esquemaDecoracion>;

export const esquemaTextoInfo = z.object({ id, texto: texto(200), visible: z.boolean() });

export const esquemaDocumento = z.object({
  version: z.literal(1),
  titulo: texto(40),
  mostrarTitulo: z.boolean(),
  /** Logo de la cabecera (ISIDRIS SUNSET). */
  logoCabecera: id.nullable(),
  altoLogoCabecera: z.number().min(40).max(220),
  fondo: id.nullable(),
  colorFondo: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  colorTexto: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  mayusculas: z.boolean(),
  /** Tamaño del texto (1 = como el original) e interlineado (1 = como el original). */
  escalaTexto: z.number().min(0.75).max(1.15),
  interlineado: z.number().min(0.7).max(1.3),
  paginas: z.union([z.literal(1), z.literal(2)]),
  categorias: z.array(esquemaCategoria).max(30),
  textos: z.array(esquemaTextoInfo).max(6),
  logos: z.array(esquemaLogo).max(16),
  decoraciones: z.array(esquemaDecoracion).max(10),
  recursos: z.record(id, esquemaRecurso),
});
export type DocumentoCarta = z.infer<typeof esquemaDocumento>;

export type CartaGuardada = {
  id: string;
  nombre: string;
  evento_id: string | null;
  evento: string | null;
  fecha: string | null;
  documento: DocumentoCarta;
  creado_en: string;
  actualizado_en: string;
  creador: string | null;
  modificador: string | null;
};

/** "$12.000": pesos sin decimales (con decimales solo si los tiene). */
export function textoPrecio(n: number) {
  const entero = Number.isInteger(n);
  return "$" + new Intl.NumberFormat("es-AR", { minimumFractionDigits: entero ? 0 : 2, maximumFractionDigits: 2 }).format(n);
}

let contador = 0;
export const nuevoId = (prefijo: string) => `${prefijo}-${Date.now().toString(36)}${(contador++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Carta Isidris Sunset tal como el PDF original (textos, precios, logos y fondo). */
export function plantillaIsidris(): DocumentoCarta {
  let n = 0;
  const p = (nombre: string, precio: number | null) => ({ id: `p${++n}`, nombre, descripcion: "", precio, visible: true });
  return {
    version: 1,
    titulo: "CARTA",
    mostrarTitulo: true,
    logoCabecera: "logo",
    altoLogoCabecera: 140.2,
    fondo: "fondo",
    colorFondo: "#c2a786",
    colorTexto: "#293324",
    mayusculas: true,
    escalaTexto: 1,
    interlineado: 1,
    paginas: 1,
    categorias: [
      {
        id: "tragos", nombre: "TRAGOS", columna: "izquierda", nuevaFila: false, pagina: 1, visible: true,
        productos: [
          p("FERNET BRANCA CON COCA-COLA", 12000), p("APEROL SPRITZ", 12000), p("CARPANO ORANGE", 10000), p("GIN TONIC", 15000),
          p("SERNOVA CON RED BULL", 15000), p("ABSOLUT CON RED BULL", 20000), p("WHISKY RED LABEL CON RED BULL", 20000),
          p("JAGGER BULL", 20000), p("MOET", 350000),
        ],
      },
      { id: "cerveza", nombre: "CERVEZA", columna: "izquierda", nuevaFila: false, pagina: 1, visible: true, productos: [p("CORONA", 8000)] },
      {
        id: "combos", nombre: "COMBOS", columna: "derecha", nuevaFila: false, pagina: 1, visible: true,
        productos: [
          p("FERNET BRANCA + 7 COCA-COLA", 95000), p("BEEFEATER + 7 TÓNICAS", 120000), p("CARPANO + POMELO + 4 SODAS", 60000),
          p("ABSOLUT + 4 RED BULL", 120000), p("WHISKY RED LABEL + 4 RED BULL", 120000), p("JAGERMEISTER + 4 RED BULL", 140000),
          p("BARON B + 4 RED BULL", 130000), p("CHANDON + 4 RED BULL", 75000), p("SERNOVA + 4 RED BULL", 95000),
          p("MOET + 4 RED BULL", 400000), p("CORONA X6", 42000), p("RED BULL X4", 24000),
        ],
      },
      {
        id: "sin-alcohol", nombre: "SIN ALCOHOL", columna: "izquierda", nuevaFila: true, pagina: 1, visible: true,
        productos: [p("RED BULL", 7000), p("LÍNEA COCA COLA", 5000), p("AGUA C/SIN GAS", 5000)],
      },
      { id: "degustacion", nombre: "DEGUSTACIÓN", columna: "derecha", nuevaFila: true, pagina: 1, visible: true, productos: [p("CUPÓN VINO X2", 15000), p("COPÓN", 5000)] },
    ],
    textos: [],
    logos: [
      { id: "corona", recurso: "corona", nombre: "Corona", alto: 45.8, fila: 1, visible: true },
      { id: "fernet-branca", recurso: "fernet-branca", nombre: "Fernet Branca", alto: 27.6, fila: 2, visible: true },
      { id: "rayo", recurso: "rayo", nombre: "Branca (isotipo)", alto: 36, fila: 2, visible: true },
      { id: "chandon", recurso: "chandon", nombre: "Chandon", alto: 11.8, fila: 2, visible: true },
    ],
    decoraciones: [],
    recursos: {
      fondo: { tipo: "plantilla", archivo: "isidris-fondo.jpg", ancho: 2339, alto: 3307 },
      logo: { tipo: "plantilla", archivo: "isidris-logo.png", ancho: 2388, alto: 1168 },
      corona: { tipo: "plantilla", archivo: "isidris-corona.png", ancho: 712, alto: 382 },
      "fernet-branca": { tipo: "plantilla", archivo: "isidris-fernet-branca.png", ancho: 296, alto: 230 },
      rayo: { tipo: "plantilla", archivo: "isidris-rayo.png", ancho: 130, alto: 300 },
      chandon: { tipo: "plantilla", archivo: "isidris-chandon.png", ancho: 628, alto: 98 },
    },
  };
}

/** Archivos de plantilla que se pueden entregar (lista cerrada). */
export const ARCHIVOS_PLANTILLA = new Set([
  "isidris-fondo.jpg", "isidris-logo.png", "isidris-corona.png", "isidris-fernet-branca.png", "isidris-rayo.png", "isidris-chandon.png",
  "archivo-narrow.ttf", "marcellus.ttf",
]);
