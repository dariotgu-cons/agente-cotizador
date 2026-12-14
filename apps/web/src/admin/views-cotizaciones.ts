// HTML de las cotizaciones del panel (SPEC-07 RN-07.12 a RN-07.14). Funciones puras; el texto externo pasa por `esc`.
import { esc } from "../ui/render.js";
import { AGENTE } from "../marca.js";
import { cantidad, dinero, fecha, porcentaje, type Cotizacion, type CotizacionResumen } from "./model.js";

const ESTADOS = { enviada: "Enviada", aceptada: "Aceptada", vencida: "Vencida" } as const;

const estado = (e: keyof typeof ESTADOS) => `<span class="estado estado--${e}">${ESTADOS[e]}</span>`;

const celda = (label: string, contenido: string, cls = "") =>
  `<td data-label="${label}"${cls && ` class="${cls}"`}>${contenido}</td>`;

const tabla = (titulos: string[], filas: string) =>
  `<table class="tabla"><thead><tr>${titulos.map((t) => `<th scope="col">${t}</th>`).join("")}</tr></thead><tbody>${filas}</tbody></table>`;

export function vistaCotizaciones(filtro: string): string {
  const opciones = [["", "Todos"], ...Object.entries(ESTADOS)]
    .map(([v, t]) => `<option value="${v}"${v === filtro ? " selected" : ""}>${t}</option>`)
    .join("");
  return `<h2>Cotizaciones</h2>
<form id="filtros-cotizaciones" class="filtro-unico"><label>Estado<select name="estado">${opciones}</select></label></form>
<div id="cotizaciones" aria-live="polite"><p class="vacio">Cargando…</p></div>`;
}

export function renderCotizaciones(lista: CotizacionResumen[]): string {
  if (lista.length === 0) return `<p class="vacio">No hay cotizaciones con ese filtro.</p>`;
  const filas = lista
    .map(
      (c) =>
        `<tr>` +
        celda("Folio", `<a href="/admin/cotizaciones/${esc(c.folio)}" data-link>${esc(c.folio)}</a>`) +
        celda("Fecha", esc(fecha(c.fecha))) +
        celda("Cliente", esc(c.cliente ?? "—")) +
        celda("Empresa", esc(c.empresa ?? "—")) +
        celda("Total", dinero(c.total, c.moneda), "num") +
        celda("Estado", estado(c.estado)) +
        celda("Disponibilidad", c.sujeto_disponibilidad ? "Sujeta a disponibilidad" : "—") +
        `</tr>`,
    )
    .join("");
  return tabla(["Folio", "Fecha", "Cliente", "Empresa", "Total", "Estado", "Disponibilidad"], filas);
}

export function vistaCotizacion(c: Cotizacion): string {
  const dato = (nombre: string, valor: string) => `<dt>${nombre}</dt><dd>${valor}</dd>`;
  const filas = c.lineas
    .map((l) => {
      const notas =
        (/[1-9]/.test(l.pct_descuento) ? `<div class="ayuda">-${porcentaje(l.pct_descuento)}% por volumen</div>` : "") +
        (l.sujeto_disponibilidad ? `<div class="aviso-campo">Sujeto a disponibilidad</div>` : "");
      return (
        `<tr>` +
        celda("Producto", `<div>${esc(l.sku)} · ${esc(l.nombre)}${notas}</div>`) +
        celda("Cantidad", `${cantidad(l.cantidad)} ${esc(l.unidad)}`, "num") +
        celda("Precio unitario", dinero(l.precio_unitario, c.moneda), "num") +
        celda("Total de línea", dinero(l.neto, c.moneda), "num") +
        `</tr>`
      );
    })
    .join("");
  const transcripcion = c.mensajes.length
    ? `<ul class="transcripcion">${c.mensajes
        .map((m) => `<li><strong>${m.rol === "paula" ? AGENTE : "Cliente"}:</strong> ${esc(m.contenido)}</li>`)
        .join("")}</ul>`
    : `<p class="vacio">Sin transcripción.</p>`;
  const aceptar =
    c.estado === "enviada"
      ? `<form id="form-aceptar" novalidate><small class="error" data-error="estado" role="alert"></small><small class="error" data-error="general" role="alert"></small>
<button class="btn btn--primario" type="submit" data-accion="aceptar">Marcar como aceptada</button></form>`
      : "";
  return `<a href="/admin/cotizaciones" data-link>← Cotizaciones</a><h2>${esc(c.folio)}</h2>
<section class="panel"><dl class="datos">${
    dato("Estado", estado(c.estado)) +
    dato("Fecha", esc(fecha(c.fecha))) +
    dato("Vigente hasta", esc(c.vigente_hasta ?? "—")) +
    dato("Cliente", esc(c.cliente ?? "—")) +
    dato("Empresa", esc(c.empresa ?? "—"))
  }</dl>
<div class="botones"><a class="btn" href="${esc(c.url_publica)}" target="_blank" rel="noopener">Ver página pública</a>${aceptar}</div></section>
<section class="panel"><h3>Líneas</h3>${tabla(["Producto", "Cantidad", "Precio unitario", "Total de línea"], filas)}
<dl class="datos totales">${
    dato("Subtotal", dinero(c.subtotal_neto, c.moneda)) +
    dato(c.iva_pct ? `${esc(c.impuesto_nombre)} (${porcentaje(c.iva_pct)}%)` : esc(c.impuesto_nombre), dinero(c.iva, c.moneda)) +
    dato("Total", `<strong>${dinero(c.total, c.moneda)}</strong>`)
  }</dl></section>
<section class="panel"><h3>Transcripción</h3>${transcripcion}</section>`;
}
