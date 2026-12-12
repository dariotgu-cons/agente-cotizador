import {
  type CotizacionVista,
  type MensajeVista,
  type TarjetaVista,
  etiquetaDescuento,
  formatCantidad,
  formatMoney,
} from "./model.js";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function imgTag(url: string | null, cls: string): string {
  return url
    ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy">`
    : `<span class="${cls} ${cls}--vacia" aria-hidden="true"></span>`;
}

/** Tarjetas de productos: imagen, nombre y precio "+ IVA"; sin existencias (RN-04.12). */
export function renderTarjetas(tarjetas: TarjetaVista[]): string {
  return tarjetas
    .map(
      (t) =>
        `<li class="tarjeta" data-sku="${esc(t.sku)}">${imgTag(t.imagen_url, "tarjeta__img")}` +
        `<span class="tarjeta__nombre">${esc(t.nombre)}</span>` +
        `<span class="tarjeta__precio">${esc(formatMoney(t.precio_unitario))} + IVA</span></li>`,
    )
    .join("");
}

/** Líneas de la cotización (RN-04.10, RN-04.13). */
export function renderLineas(cot: CotizacionVista, resaltadas: ReadonlySet<string> = new Set()): string {
  return cot.lineas
    .map((l) => {
      const desc = etiquetaDescuento(l.pct_descuento);
      return (
        `<li class="linea${resaltadas.has(l.sku) ? " linea--resaltada" : ""}" data-sku="${esc(l.sku)}">` +
        imgTag(l.imagen_url, "linea__img") +
        `<div class="linea__cuerpo"><span class="linea__nombre">${esc(l.nombre)}</span>` +
        `<span class="linea__detalle">${esc(formatCantidad(l.cantidad))} ${esc(l.unidad)} · ${esc(formatMoney(l.precio_unitario))} c/u</span>` +
        (desc ? `<span class="etiqueta etiqueta--desc">${esc(desc)}</span>` : "") +
        (l.sujeto_disponibilidad ? `<span class="etiqueta etiqueta--disp">Sujeto a disponibilidad</span>` : "") +
        `</div><span class="linea__total">${esc(formatMoney(l.neto))}</span></li>`
      );
    })
    .join("");
}

/** Subtotal e IVA (al expandir) y total (siempre visible, RN-04.11). */
export function renderTotales(cot: CotizacionVista): { desglose: string; total: string } {
  return {
    desglose:
      `<div><dt>Subtotal</dt><dd>${esc(formatMoney(cot.subtotal_neto))}</dd></div>` +
      `<div><dt>IVA</dt><dd>${esc(formatMoney(cot.iva))}</dd></div>`,
    total: esc(formatMoney(cot.total)),
  };
}

/** Transcripción de la conversación (RN-03.24). */
export function renderMensajes(mensajes: MensajeVista[]): string {
  return mensajes
    .map(
      (m) =>
        `<li class="burbuja burbuja--${m.role}"><strong>${m.role === "paula" ? "Paula" : "Tú"}:</strong> ${esc(m.text)}</li>`,
    )
    .join("");
}

/** Mismo resumen que lee Paula antes de finalizar: líneas y total con IVA (RN-04.18). */
export function renderResumen(cot: CotizacionVista): string {
  return (
    cot.lineas
      .map(
        (l) =>
          `<li><span>${esc(formatCantidad(l.cantidad))} ${esc(l.unidad)} · ${esc(l.nombre)}</span>` +
          `<span>${esc(formatMoney(l.neto))}</span></li>`,
      )
      .join("") + `<li class="resumen__total"><span>Total con IVA</span><span>${esc(formatMoney(cot.total))}</span></li>`
  );
}
