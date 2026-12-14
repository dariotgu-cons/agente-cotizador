// PDF de la cotización (SPEC-05 RN-05.12): mismo contenido que la página, a partir de la misma vista,
// dibujado con pdfkit para no necesitar navegador headless. No calcula ningún monto.
import PDFDocument from "pdfkit";
import type { VistaCotizacion } from "./vista.js";

/** Devuelve PNG o JPEG, o null si no hay imagen. */
export type CargarMiniatura = (url: string) => Promise<Buffer | null>;

const COLOR = { texto: "#1f2933", suave: "#5f6b76", marca: "#b04e0a", ok: "#1d7a46", alerta: "#b42318", aviso: "#855800", linea: "#e3ded3" };
const COLOR_ESTADO = { enviada: COLOR.marca, aceptada: COLOR.ok, vencida: COLOR.alerta } as const;
const NORMAL = "Helvetica";
const NEGRITA = "Helvetica-Bold";

const MARGEN = 40;
const ANCHO = 612 - MARGEN * 2; // carta
const FIN = 792 - MARGEN;
const FOTO = 40;
const COLUMNAS = [
  { titulo: "Producto", ancho: 232 },
  { titulo: "Cantidad", ancho: 70 },
  { titulo: "Precio unitario", ancho: 68 },
  { titulo: "Descuento por volumen", ancho: 92 },
  { titulo: "Total", ancho: 70 },
];

export async function generarPdf(v: VistaCotizacion, cargarMiniatura: CargarMiniatura): Promise<Buffer> {
  const urls = [...new Set(v.lineas.flatMap((l) => (l.imagen_url ? [l.imagen_url] : [])))];
  const fotos = new Map(await Promise.all(urls.map(async (u) => [u, await cargarMiniatura(u)] as const)));

  const doc = new PDFDocument({ size: "LETTER", margin: MARGEN, info: { Title: `Cotización ${v.folio}` } });
  const trozos: Buffer[] = [];
  const listo = new Promise<Buffer>((ok, error) => {
    doc.on("data", (d: Buffer) => trozos.push(d));
    doc.on("end", () => ok(Buffer.concat(trozos)));
    doc.on("error", error);
  });

  let y = MARGEN;
  const fuente = (nombre: string, tam: number, color: string) => doc.font(nombre).fontSize(tam).fillColor(color);
  /** Escribe un párrafo en `y` y avanza. */
  const parrafo = (texto: string, { nombre = NORMAL, tam = 10, color = COLOR.texto, x = MARGEN, ancho = ANCHO, link = "" } = {}) => {
    fuente(nombre, tam, color);
    const alto = doc.heightOfString(texto, { width: ancho });
    if (y + alto > FIN) nuevaPagina();
    fuente(nombre, tam, color).text(texto, x, y, { width: ancho, ...(link ? { link, underline: true } : {}) });
    y += alto + 2;
  };
  const raya = (color = COLOR.linea, grosor = 1, desde = MARGEN) =>
    doc.moveTo(desde, y).lineTo(MARGEN + ANCHO, y).lineWidth(grosor).strokeColor(color).stroke();
  const nuevaPagina = () => {
    doc.addPage();
    y = MARGEN;
  };

  // Encabezado (RN-05.4): el logo es el mismo dibujo de la página.
  const { nombre, telefono, correo } = v.empresa;
  doc.save().translate(MARGEN, y).scale(0.75);
  doc.roundedRect(0, 0, 48, 48, 10).fill(COLOR.marca);
  doc.circle(24, 26, 9).fill("#ffffff");
  doc.rect(6, 26, 36, 14).fill(COLOR.marca);
  doc.path("M9 29h30M14 34h20").lineWidth(3).lineCap("round").stroke("#ffffff");
  doc.restore();
  fuente(NEGRITA, 18, COLOR.texto).text(nombre, MARGEN + 46, y + 9, { width: ANCHO - 46 });
  y = Math.max(doc.y, y + 36) + 14;

  const arriba = y;
  parrafo(`Cotización ${v.folio}`, { nombre: NEGRITA, tam: 13, ancho: 360 });
  parrafo(`Emitida ${v.emitida}`, { ancho: 360 });
  if (v.vigente_hasta) parrafo(`Vigente hasta ${v.vigente_hasta}`, { ancho: 360 });
  const colorEstado = COLOR_ESTADO[v.estado];
  doc.roundedRect(MARGEN + ANCHO - 90, arriba, 90, 22, 11).lineWidth(1).strokeColor(colorEstado).stroke();
  fuente(NEGRITA, 11, colorEstado).text(v.estado, MARGEN + ANCHO - 90, arriba + 6, { width: 90, align: "center" });
  y += 8;

  if (v.aviso) {
    fuente(NEGRITA, 10, COLOR.alerta);
    const alto = doc.heightOfString(v.aviso, { width: ANCHO - 16 }) + 16;
    doc.roundedRect(MARGEN, y, ANCHO, alto, 6).fill("#fdecea");
    fuente(NEGRITA, 10, "#8a1c12").text(v.aviso, MARGEN + 8, y + 8, { width: ANCHO - 16 });
    y += alto + 8;
  }

  // Cliente (RN-05.5); el correo ya viene enmascarado en la vista.
  const { cliente } = v;
  if (cliente.nombre) parrafo(`Cliente: ${cliente.nombre}`);
  if (cliente.empresa) parrafo(`Empresa: ${cliente.empresa}`);
  if (cliente.correo) parrafo(`Correo: ${cliente.correo}`);
  y += 10;

  // Líneas (RN-05.6).
  const celdas = (valores: string[], alturaY: number) => {
    let x = MARGEN + COLUMNAS[0]!.ancho;
    valores.forEach((valor, i) => {
      const { ancho } = COLUMNAS[i + 1]!;
      doc.text(valor, x + 4, alturaY, { width: ancho - 4, align: "right" });
      x += ancho;
    });
  };
  const encabezadoTabla = () => {
    fuente(NEGRITA, 8, COLOR.suave).text(COLUMNAS[0]!.titulo, MARGEN, y + 10, { width: COLUMNAS[0]!.ancho });
    let x = MARGEN + COLUMNAS[0]!.ancho;
    for (const { titulo, ancho } of COLUMNAS.slice(1)) {
      // Alineado abajo: algunos títulos ocupan dos renglones.
      const alto = doc.heightOfString(titulo, { width: ancho - 4 });
      doc.text(titulo, x + 4, y + 20 - alto, { width: ancho - 4, align: "right" });
      x += ancho;
    }
    y += 24;
    raya();
  };
  if (y + 24 + FOTO + 12 > FIN) nuevaPagina();
  encabezadoTabla();

  const anchoNombre = COLUMNAS[0]!.ancho - FOTO - 8;
  for (const l of v.lineas) {
    const descripcion: [string, string, number, string][] = [
      [l.nombre, NEGRITA, 10, COLOR.texto],
      [l.sku, NORMAL, 8, COLOR.suave],
    ];
    if (l.sujeto_disponibilidad) descripcion.push(["Sujeto a disponibilidad", NORMAL, 8, COLOR.aviso]);
    const altoTexto = descripcion.reduce((suma, [t, f, tam]) => suma + fuente(f, tam, COLOR.texto).heightOfString(t, { width: anchoNombre }), 0);
    const alto = Math.max(FOTO, altoTexto) + 12;
    if (y + alto > FIN) {
      nuevaPagina();
      encabezadoTabla();
    }

    const foto = l.imagen_url ? fotos.get(l.imagen_url) : null;
    if (foto) doc.image(foto, MARGEN, y + 6, { fit: [FOTO, FOTO] });
    doc.roundedRect(MARGEN, y + 6, FOTO, FOTO, 4).lineWidth(0.5).strokeColor(COLOR.linea).stroke();
    if (!foto) fuente(NORMAL, 7, COLOR.suave).text("Sin imagen", MARGEN, y + 22, { width: FOTO, align: "center" });

    let yTexto = y + 6;
    for (const [t, f, tam, color] of descripcion) {
      fuente(f, tam, color).text(t, MARGEN + FOTO + 8, yTexto, { width: anchoNombre });
      yTexto = doc.y;
    }
    fuente(NORMAL, 9, COLOR.texto);
    celdas([l.cantidad, l.precio_unitario, l.descuento ?? "—", l.total], y + 6);
    y += alto;
    raya();
  }

  // Totales (RN-05.7), juntos en la misma página.
  if (y + 70 > FIN) nuevaPagina();
  y += 10;
  const izquierda = MARGEN + ANCHO - 240;
  const total = (etiqueta: string, monto: string, f: string, tam: number) => {
    fuente(f, tam, COLOR.texto).text(etiqueta, izquierda, y, { width: 130 });
    doc.text(monto, izquierda + 130, y, { width: 110, align: "right" });
    y += tam + 6;
  };
  total("Subtotal neto", v.subtotal_neto, NORMAL, 10);
  total(v.iva_etiqueta, v.iva, NORMAL, 10);
  raya(COLOR.texto, 1.5, izquierda);
  y += 6;
  total(`Total (${v.moneda})`, v.total, NEGRITA, 13);

  // Notas (RN-05.8) y contacto (RN-05.9).
  y += 12;
  for (const nota of v.notas) parrafo(nota, { tam: 9, color: COLOR.suave });
  y += 12;
  if (y + 45 > FIN) nuevaPagina();
  parrafo("Contacto", { nombre: NEGRITA, tam: 11 });
  parrafo(telefono, { color: COLOR.marca, link: `tel:${telefono.replace(/[^\d+]/g, "")}` });
  parrafo(correo, { color: COLOR.marca, link: `mailto:${correo}` });

  doc.end();
  return listo;
}
