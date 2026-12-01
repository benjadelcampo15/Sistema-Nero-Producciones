import "server-only";
import PDFDocument from "pdfkit";
import { ALTO, ANCHO, maquetar } from "./maquetar";
import type { DocumentoCarta } from "./tipos";

/** A4 sale como la misma carta achicada (A4 / A3 = 0,7071), sin cambiar el diseño. */
export type Tamano = "A3" | "A4";
const A4 = { ancho: 595.28, alto: 841.89 };

type Archivos = {
  fuentes: { titulo: Buffer; cuerpo: Buffer };
  /** Imagen (PNG o JPG) de cada recurso de la carta. */
  imagenes: Map<string, Buffer>;
};

/**
 * PDF imprimible de la carta: dibuja exactamente lo que calculó la maquetación
 * (lo mismo que muestra la vista previa), con las tipografías incrustadas.
 * Solo lee: no modifica nada.
 */
export function pdfCarta(doc: DocumentoCarta, nombre: string, archivos: Archivos, tamano: Tamano = "A3"): Promise<Buffer> {
  const m = maquetar(doc);
  const escala = tamano === "A4" ? A4.ancho / ANCHO : 1;
  const pdf = new PDFDocument({
    size: tamano === "A4" ? [A4.ancho, A4.alto] : [ANCHO, ALTO],
    margin: 0,
    autoFirstPage: false,
    info: { Title: nombre, Author: "Planix", Creator: "Planix" },
  });
  pdf.registerFont("titulo", archivos.fuentes.titulo);
  pdf.registerFont("cuerpo", archivos.fuentes.cuerpo);
  const partes: Buffer[] = [];
  pdf.on("data", (b: Buffer) => partes.push(b));
  const listo = new Promise<Buffer>((resolver, rechazar) => {
    pdf.on("end", () => resolver(Buffer.concat(partes)));
    pdf.on("error", rechazar);
  });

  for (const pagina of m.paginas) {
    pdf.addPage();
    pdf.save();
    if (escala !== 1) pdf.scale(escala);
    // Color de fondo por si la imagen de fondo no cubre (o no hay).
    pdf.rect(0, 0, ANCHO, ALTO).fill(doc.colorFondo);
    for (const el of pagina.elementos) {
      if (el.tipo === "imagen") {
        const img = archivos.imagenes.get(el.recurso);
        if (img) pdf.image(img, el.x, el.y, { width: el.ancho, height: el.alto });
        continue;
      }
      pdf
        .font(el.fuente)
        .fontSize(el.tam)
        .fillColor(doc.colorTexto, el.opacidad ?? 1)
        .text(el.texto, el.x, el.y, {
          lineBreak: false,
          baseline: "alphabetic",
          characterSpacing: el.espaciado,
          // Sin interletrado automático ni ligaduras: así mide igual que la vista previa.
          features: { kern: false, liga: false } as never,
        });
    }
    pdf.restore();
  }
  pdf.end();
  return listo;
}
