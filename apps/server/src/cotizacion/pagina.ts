// HTML de la página pública de la cotización (SPEC-05). Se arma en el servidor y va en una sola
// respuesta, con estilos y script en línea, para cargar rápido en 4G (RN-05.16).
import type { VistaCotizacion } from "./vista.js";

const ENTIDADES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ENTIDADES[c]!);

const ESTILOS = `
:root { --bg: #f6f4ef; --card: #fff; --ink: #1f2933; --muted: #5f6b76; --brand: #b04e0a; --ok: #1d7a46; --warn: #855800; --line: #e3ded3; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.4 system-ui, sans-serif; overflow-wrap: anywhere; }
main { max-width: 840px; margin: 0 auto; padding: 16px; }
h1 { margin: 0; font-size: 1.25rem; }
h2 { margin: 0 0 4px; font-size: 1rem; }
p { margin: 0; }
a { color: var(--brand); }
.marca { display: flex; align-items: center; gap: 12px; }
.marca svg { flex: none; width: 48px; height: 48px; }
.datos { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin: 12px 0; }
.estado { display: inline-block; padding: 2px 10px; border-radius: 999px; border: 1px solid currentColor; font-weight: 700; }
.estado--enviada { color: var(--brand); }
.estado--aceptada { color: var(--ok); }
.estado--vencida { color: #b42318; }
.aviso { margin: 12px 0; padding: 12px; border-radius: 8px; background: #fdecea; color: #8a1c12; font-weight: 600; }
.caja { margin: 12px 0; padding: 12px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
table { width: 100%; border-collapse: collapse; background: var(--card); }
th, td { padding: 8px; border-bottom: 1px solid var(--line); text-align: right; vertical-align: top; }
th:first-child, td:first-child { text-align: left; }
th { font-size: .8rem; color: var(--muted); overflow-wrap: normal; }
td:not(:first-child) { white-space: nowrap; }
.producto { display: flex; gap: 10px; }
.foto { flex: none; width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; color: var(--muted); font-size: .6rem; text-align: center; }
.foto img { width: 100%; height: 100%; object-fit: contain; }
.nombre { display: block; font-weight: 600; }
.sku { display: block; color: var(--muted); font-size: .8rem; }
.disp { display: inline-block; margin-top: 4px; padding: 1px 6px; border-radius: 4px; background: #fff0cc; color: var(--warn); font-size: .75rem; }
.total-linea { font-weight: 700; }
dl { margin: 12px 0 0 auto; max-width: 320px; }
dl div { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; }
dt, dd { margin: 0; }
.total { font-size: 1.25rem; font-weight: 700; border-top: 2px solid var(--ink); }
.notas { margin: 16px 0; color: var(--muted); font-size: .9rem; }
.acciones { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.btn { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 8px 16px; border: 1px solid var(--brand); border-radius: 8px; background: var(--card); color: var(--brand); font: inherit; font-weight: 600; text-align: center; text-decoration: none; cursor: pointer; }
.btn--primario { background: var(--brand); color: #fff; }
.toast { position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%); padding: 8px 16px; border-radius: 8px; background: var(--ink); color: #fff; white-space: nowrap; }
@media screen and (max-width: 719px) {
  main { padding-bottom: 96px; }
  table, tbody, .linea, .linea td { display: block; }
  table { background: none; }
  thead { display: none; }
  .linea { margin-bottom: 12px; padding: 8px 12px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
  .linea td { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; border: 0; }
  .linea td::before { content: attr(data-label); color: var(--muted); }
  .linea td:first-child { display: block; padding-bottom: 8px; }
  .linea td:first-child::before { content: none; }
  .acciones { position: fixed; left: 0; right: 0; bottom: 0; margin: 0; padding: 8px 8px calc(8px + env(safe-area-inset-bottom)); background: var(--card); border-top: 1px solid var(--line); }
  .btn { flex: 1; min-width: 0; padding: 8px 4px; font-size: .9rem; }
}
@media print {
  body { background: #fff; font-size: 12px; }
  main { max-width: none; padding: 0; }
  .acciones, .toast { display: none !important; }
  .linea, dl { break-inside: avoid; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

/** Compartir (RN-05.13), Imprimir (RN-05.14) y marcador de imagen rota. Exportado para probarlo. */
export const SCRIPT_PAGINA = `
(() => {
  const aviso = document.getElementById("aviso-enlace");
  let reloj;
  const avisar = (mensaje) => {
    aviso.textContent = mensaje;
    aviso.hidden = false;
    clearTimeout(reloj);
    reloj = setTimeout(() => { aviso.hidden = true; }, 4000);
  };
  const copiar = async (url) => {
    try { await navigator.clipboard.writeText(url); return true; } catch {}
    // sin HTTPS no existe el portapapeles asíncrono
    try {
      const area = document.createElement("textarea");
      area.value = url;
      document.body.appendChild(area);
      area.select();
      const copiado = document.execCommand("copy");
      area.remove();
      return copiado;
    } catch { return false; }
  };
  document.getElementById("btn-compartir").addEventListener("click", async () => {
    const url = location.href;
    if (navigator.share) {
      try { await navigator.share({ title: document.title, url }); return; }
      catch (e) { if (e.name === "AbortError") return; }
    }
    if (await copiar(url)) avisar("Enlace copiado");
    else window.prompt("Copia este enlace", url);
  });
  document.getElementById("btn-imprimir").addEventListener("click", () => window.print());
  for (const img of document.querySelectorAll(".foto img")) {
    const sinImagen = () => { img.parentNode.textContent = "Sin imagen"; };
    if (img.complete && !img.naturalWidth) sinImagen();
    else img.addEventListener("error", sinImagen);
  }
})();
`;

const LOGO =
  '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="10" fill="#b04e0a"/>' +
  '<circle cx="24" cy="26" r="9" fill="#fff"/><rect x="6" y="26" width="36" height="14" fill="#b04e0a"/>' +
  '<path d="M9 29h30M14 34h20" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';

const documento = (titulo: string, cuerpo: string) =>
  '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<meta name="robots" content="noindex">' +
  '<link rel="icon" href="data:,">' +
  `<title>${esc(titulo)}</title><style>${ESTILOS}</style></head><body>${cuerpo}</body></html>`;

function filaLinea(l: VistaCotizacion["lineas"][number]): string {
  const foto = l.imagen_url
    ? `<img src="${esc(l.imagen_url)}" alt="" width="56" height="56" decoding="async">`
    : "Sin imagen";
  return (
    `<tr class="linea"><td><div class="producto"><span class="foto">${foto}</span><span>` +
    `<span class="nombre">${esc(l.nombre)}</span><span class="sku">${esc(l.sku)}</span>` +
    (l.sujeto_disponibilidad ? '<span class="disp">Sujeto a disponibilidad</span>' : "") +
    "</span></div></td>" +
    `<td data-label="Cantidad">${esc(l.cantidad)}</td>` +
    `<td data-label="Precio unitario">${esc(l.precio_unitario)}</td>` +
    `<td data-label="Descuento por volumen">${esc(l.descuento ?? "—")}</td>` +
    `<td data-label="Total" class="total-linea">${esc(l.total)}</td></tr>`
  );
}

/** `ruta` es la de la propia página, `/c/:token`. */
export function renderPagina(v: VistaCotizacion, ruta: string): string {
  const cliente = [
    ["Cliente", v.cliente.nombre],
    ["Empresa", v.cliente.empresa],
    ["Correo", v.cliente.correo],
  ]
    .flatMap(([etiqueta, valor]) => (valor ? [`<p>${etiqueta}: <strong>${esc(valor)}</strong></p>`] : []))
    .join("");
  const { nombre, telefono, correo } = v.empresa;
  return documento(
    `Cotización ${v.folio} · ${nombre}`,
    "<main>" +
      `<header><div class="marca">${LOGO}<h1>${esc(nombre)}</h1></div>` +
      `<div class="datos"><div><h2>Cotización ${esc(v.folio)}</h2><p>Emitida ${esc(v.emitida)}</p>` +
      (v.vigente_hasta ? `<p>Vigente hasta ${esc(v.vigente_hasta)}</p>` : "") +
      `</div><p><span class="estado estado--${v.estado}">${v.estado}</span></p></div></header>` +
      (v.aviso ? `<p class="aviso" role="alert">${esc(v.aviso)}</p>` : "") +
      (cliente ? `<section class="caja">${cliente}</section>` : "") +
      '<table><thead><tr><th scope="col">Producto</th><th scope="col">Cantidad</th><th scope="col">Precio unitario</th>' +
      '<th scope="col">Descuento por volumen</th><th scope="col">Total</th></tr></thead>' +
      `<tbody>${v.lineas.map(filaLinea).join("")}</tbody></table>` +
      `<dl><div><dt>Subtotal neto</dt> <dd>${v.subtotal_neto}</dd></div>` +
      `<div><dt>${esc(v.iva_etiqueta)}</dt> <dd>${v.iva}</dd></div>` +
      `<div class="total"><dt>Total (USD)</dt> <dd>${v.total}</dd></div></dl>` +
      `<div class="notas">${v.notas.map((n) => `<p>${esc(n)}</p>`).join("")}</div>` +
      '<section class="caja"><h2>Contacto</h2>' +
      `<p><a href="tel:${esc(telefono.replace(/[^\d+]/g, ""))}">${esc(telefono)}</a></p>` +
      `<p><a href="mailto:${esc(correo)}">${esc(correo)}</a></p></section>` +
      // La ruta /pdf la sirve T-4.2 (RN-05.12).
      `<nav class="acciones" aria-label="Acciones"><a class="btn btn--primario" href="${esc(ruta)}/pdf">Descargar PDF</a>` +
      '<button class="btn" type="button" id="btn-compartir">Compartir</button>' +
      '<button class="btn" type="button" id="btn-imprimir">Imprimir</button></nav>' +
      '<p id="aviso-enlace" class="toast" role="status" hidden></p>' +
      `</main><script>${SCRIPT_PAGINA}</script>`,
  );
}

const paginaMensaje = (titulo: string, detalle: string) =>
  documento(titulo, `<main><h1>${titulo}</h1><p>${detalle}</p></main>`);

/** RN-05.2: no revela si el folio existe. */
export const PAGINA_NO_ENCONTRADA = paginaMensaje("No encontramos esta cotización", "Revisa que el enlace esté completo.");
export const PAGINA_ERROR = paginaMensaje("No pudimos mostrar la cotización", "Intenta de nuevo en unos minutos.");
