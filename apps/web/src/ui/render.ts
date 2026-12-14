import {
  type CotizacionVista,
  type TarjetaVista,
  type Visor,
  TEXTO_VISOR_REPOSO,
  etiquetaDescuento,
  formatCantidad,
  formatMoney,
} from "./model.js";
import { region } from "../admin/model.js";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Imagen con su marcador debajo: se ve sin `imagen_url` o cuando la carga falla (se quita el <img>). */
function foto(url: string | null, cls: string, marca = "Sin imagen"): string {
  return (
    `<span class="foto ${cls}"><span class="foto__marca" aria-hidden="true">${marca}</span>` +
    (url ? `<img src="${esc(url)}" alt="">` : "") +
    `</span>`
  );
}

/** Tarjetas de productos: imagen, nombre y precio "+ impuesto"; sin existencias (RN-04.12). */
export function renderTarjetas(tarjetas: TarjetaVista[]): string {
  return tarjetas
    .map(
      (t) =>
        `<li class="tarjeta" data-sku="${esc(t.sku)}">${foto(t.imagen_url, "tarjeta__img")}` +
        `<span class="tarjeta__nombre">${esc(t.nombre)}</span>` +
        `<span class="tarjeta__precio">${esc(formatMoney(t.precio_unitario))} + ${esc(region.impuesto_nombre)}</span></li>`,
    )
    .join("");
}

/** Contenido del área de imagen: sugerencias, último material o marcador en reposo (RN-04.21). */
export function renderVisor(visor: Visor): string {
  switch (visor.tipo) {
    case "sugerencias":
      return renderTarjetas(visor.tarjetas);
    case "material":
      return (
        `<li class="tarjeta tarjeta--grande" data-sku="${esc(visor.sku)}">${foto(visor.imagen_url, "tarjeta__img")}` +
        `<span class="tarjeta__nombre">${esc(visor.nombre)}</span></li>`
      );
    case "reposo":
      return (
        `<li class="tarjeta tarjeta--grande">${foto(null, "tarjeta__img", "Materiales")}` +
        `<span class="tarjeta__nombre">${TEXTO_VISOR_REPOSO}</span></li>`
      );
  }
}

/** Líneas de la cotización (RN-04.10, RN-04.13). */
export function renderLineas(cot: CotizacionVista, resaltadas: ReadonlySet<string> = new Set()): string {
  return cot.lineas
    .map((l) => {
      const desc = etiquetaDescuento(l.pct_descuento);
      return (
        `<li class="linea${resaltadas.has(l.sku) ? " linea--resaltada" : ""}" data-sku="${esc(l.sku)}">` +
        foto(l.imagen_url, "linea__img") +
        `<div class="linea__cuerpo"><span class="linea__nombre">${esc(l.nombre)}</span>` +
        `<span class="linea__detalle">${esc(formatCantidad(l.cantidad))} ${esc(l.unidad)} · ${esc(formatMoney(l.precio_unitario))} c/u</span>` +
        (desc ? `<span class="etiqueta etiqueta--desc">${esc(desc)}</span>` : "") +
        (l.sujeto_disponibilidad ? `<span class="etiqueta etiqueta--disp">Sujeto a disponibilidad</span>` : "") +
        `</div><span class="linea__total">${esc(formatMoney(l.neto))}</span></li>`
      );
    })
    .join("");
}

/** Subtotal, IVA y total (el total siempre visible, RN-04.11). */
export function renderTotales(cot: CotizacionVista): { desglose: string; total: string } {
  return {
    desglose:
      `<div><dt>Subtotal</dt><dd>${esc(formatMoney(cot.subtotal_neto))}</dd></div>` +
      `<div><dt>${esc(region.impuesto_nombre)}</dt><dd>${esc(formatMoney(cot.iva))}</dd></div>`,
    total: esc(formatMoney(cot.total)),
  };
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
      .join("") + `<li class="resumen__total"><span>Total con ${esc(region.impuesto_nombre)}</span><span>${esc(formatMoney(cot.total))}</span></li>`
  );
}
