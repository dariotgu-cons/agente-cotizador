// Panel del operador: navegación sin recargar y guardados con confirmación o error junto al campo (RN-07.15).
import { crearApi, type Respuesta } from "./api.js";
import {
  datosAjuste,
  datosProducto,
  datosTramos,
  fijarRegion,
  queryFiltros,
  ruta,
  type CamposFormulario,
  type Cotizacion,
  type CotizacionResumen,
  type Filtros,
  type Movimiento,
  type AtributoDef,
  type Extras,
  type Producto,
  type Tramo,
} from "./model.js";
import {
  filaTramo,
  formularioAjuste,
  formularioProducto,
  renderHistorial,
  renderProductos,
  seccionImagen,
  seccionTramos,
  vistaLista,
  vistaLogin,
} from "./views.js";
import { renderCotizaciones, vistaCotizacion, vistaCotizaciones } from "./views-cotizaciones.js";
import { esc } from "../ui/render.js";

interface Lista {
  productos: Producto[];
  categorias: string[];
  unidades: string[];
  nombre_empresa?: string;
  atributos_def?: AtributoDef[];
  codigos_alternos?: boolean;
}

/** Campos extra del paquete activo para el formulario de producto (RN-08.16, RN-08.17). */
const extrasDe = (l: Lista): Extras => ({ atributos: l.atributos_def ?? [], codigos: l.codigos_alternos ?? false });
interface Detalle {
  producto: Producto;
  tramos: Tramo[];
  historial: Movimiento[];
}
interface Guardado {
  producto: Producto;
  avisos?: Record<string, string>;
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string, raiz: ParentNode = document) => raiz.querySelector<T>(sel)!;
const vista = $("#vista");
const dialogo = $<HTMLDialogElement>("#dialogo");

const filtros: Filtros = { q: "", categoria: "", estado: "", activo: "" };
const filtrosCotizaciones = { estado: "" };
/** Cada pantalla nueva invalida las respuestas pendientes de la anterior. */
let turno = 0;

const api = crearApi(
  (url, init) => fetch(url, init),
  () => ir("/admin/login", true),
);

function ir(path: string, reemplazar = false): void {
  history[reemplazar ? "replaceState" : "pushState"](null, "", path);
  void pintar();
}

let reloj: number | undefined;
function confirmar(mensaje: string): void {
  const toast = $("#toast");
  toast.textContent = mensaje;
  toast.hidden = false;
  window.clearTimeout(reloj);
  reloj = window.setTimeout(() => (toast.hidden = true), 4000);
}

/** Valores del formulario: texto, o booleano en las casillas. */
function campos(raiz: ParentNode): CamposFormulario {
  const out: CamposFormulario = {};
  for (const el of raiz.querySelectorAll<HTMLInputElement>("input[name], select[name], textarea[name]")) {
    if (el.type !== "file") out[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return out;
}

/** Cada error va junto a su campo; lo que no tenga lugar, al espacio general (RN-07.15). */
function mostrarErrores(form: HTMLElement, errores: Record<string, string>): void {
  for (const el of form.querySelectorAll("[data-error]")) el.textContent = "";
  const sueltos: string[] = [];
  let primero: Element | null = null;
  for (const [clave, mensaje] of Object.entries(errores)) {
    const [campo = "", indice, subcampo] = clave.split(".");
    // "tramos.1.porcentaje" va a la fila 1; "sinonimos.3" al campo de sinónimos.
    const destino =
      campo === "tramos" && subcampo
        ? form.querySelectorAll(".tramo")[Number(indice)]?.querySelector(`[data-error="${subcampo}"]`)
        : form.querySelector(`[data-error="${CSS.escape(campo === "atributos" ? clave : campo)}"]`);
    if (destino) {
      destino.textContent = mensaje;
      primero ??= destino;
    } else sueltos.push(mensaje);
  }
  const general = form.querySelector('[data-error="general"]');
  if (sueltos.length && general) {
    general.textContent = sueltos.join(" ");
    primero ??= general;
  } else if (sueltos.length) confirmar(sueltos.join(" "));
  primero?.scrollIntoView({ block: "nearest" });
}

/** Envía con el botón deshabilitado para no duplicar el guardado. */
async function guardar<T>(form: HTMLFormElement, envio: () => Promise<Respuesta<T>>): Promise<T | null> {
  const boton = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  if (boton.disabled) return null;
  boton.disabled = true;
  mostrarErrores(form, {});
  const res = await envio();
  boton.disabled = false;
  if (res.ok) return res.datos;
  mostrarErrores(form, res.errores);
  return null;
}

function alEnviar(form: HTMLFormElement, fn: () => Promise<void>): void {
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void fn();
  });
}

function mostrarFallo(
  res: { errores: Record<string, string> },
  volver = { href: "/admin", texto: "Volver a productos" },
): void {
  vista.innerHTML = `<p class="error">${esc(Object.values(res.errores).join(" "))}</p><a class="btn" href="${volver.href}" data-link>${volver.texto}</a>`;
}

function marca(nombre: string | undefined, regionServidor?: object): void {
  fijarRegion(regionServidor as Parameters<typeof fijarRegion>[0]);
  if (!nombre) return;
  $("#marca").textContent = nombre;
  document.title = `Panel · ${nombre}`;
}

async function pintar(): Promise<void> {
  const actual = ++turno;
  const r = ruta(location.pathname);
  if (dialogo.open) dialogo.close();
  $("#btn-salir").hidden = r.vista === "login";
  $("#nav").hidden = r.vista === "login";
  const enCotizaciones = r.vista === "cotizaciones" || r.vista === "cotizacion";
  for (const a of document.querySelectorAll("#nav a")) {
    if ((a.getAttribute("href") === "/admin/cotizaciones") === enCotizaciones) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (r.vista === "login") return pintarLogin();
  vista.innerHTML = `<p class="vacio">Cargando…</p>`;
  window.scrollTo(0, 0);
  if (r.vista === "lista") return pintarLista(actual);
  if (r.vista === "cotizaciones") return pintarCotizaciones(actual);
  if (r.vista === "cotizacion") return pintarCotizacion(r.folio, actual);
  const lista = await api<Lista>("GET", "/productos");
  if (actual !== turno) return;
  if (!lista.ok) return mostrarFallo(lista);
  marca(lista.datos.nombre_empresa, lista.datos);
  if (r.vista === "nuevo") return pintarNuevo(lista.datos);
  return pintarProducto(r.sku, lista.datos, actual);
}

function pintarLogin(): void {
  vista.innerHTML = vistaLogin();
  const form = $<HTMLFormElement>("#form-login");
  alEnviar(form, async () => {
    if (await guardar(form, () => api("POST", "/login", { password: campos(form).password }))) ir("/admin", true);
  });
}

async function pintarLista(actual: number): Promise<void> {
  let consulta = 0;
  let productos: Producto[] = [];
  let categorias: string[] = [];

  async function cargar(): Promise<boolean> {
    const mia = ++consulta;
    const res = await api<Lista>("GET", `/productos${queryFiltros(filtros)}`);
    if (actual !== turno || mia !== consulta) return false;
    if (!res.ok) {
      mostrarFallo(res);
      return false;
    }
    ({ productos, categorias } = res.datos);
    marca(res.datos.nombre_empresa, res.datos);
    const destino = document.querySelector("#productos");
    if (destino) destino.innerHTML = renderProductos(productos);
    return true;
  }

  if (!(await cargar())) return;
  vista.innerHTML = vistaLista(filtros, categorias);
  $("#productos").innerHTML = renderProductos(productos);

  const form = $<HTMLFormElement>("#filtros");
  let espera: number | undefined;
  form.addEventListener("input", () => {
    Object.assign(filtros, campos(form));
    window.clearTimeout(espera);
    espera = window.setTimeout(() => void cargar(), 200);
  });
  form.addEventListener("submit", (e) => e.preventDefault());

  $("#productos").addEventListener("click", async (e) => {
    const boton = (e.target as Element).closest<HTMLButtonElement>("button[data-accion]");
    const sku = boton?.closest("tr")?.dataset.sku;
    const producto = productos.find((p) => p.sku === sku);
    if (!boton || !producto) return;
    if (boton.dataset.accion === "ajustar") return abrirAjuste(producto, cargar);
    boton.disabled = true;
    const res = await api("PATCH", `/productos/${producto.sku}`, { activo: !producto.activo });
    boton.disabled = false;
    if (!res.ok) return confirmar(Object.values(res.errores).join(" "));
    confirmar(`${producto.sku} ${producto.activo ? "desactivado" : "activado"}.`);
    void cargar();
  });
}

const VOLVER_COTIZACIONES = { href: "/admin/cotizaciones", texto: "Volver a cotizaciones" };

/** Lista con filtro por estado (RN-07.12). */
async function pintarCotizaciones(actual: number): Promise<void> {
  let consulta = 0;
  vista.innerHTML = vistaCotizaciones(filtrosCotizaciones.estado);

  async function cargar(): Promise<void> {
    const mia = ++consulta;
    const res = await api<{ cotizaciones: CotizacionResumen[]; nombre_empresa?: string }>(
      "GET",
      `/cotizaciones?${new URLSearchParams(filtrosCotizaciones)}`,
    );
    if (actual !== turno || mia !== consulta) return;
    if (!res.ok) return mostrarFallo(res, VOLVER_COTIZACIONES);
    marca(res.datos.nombre_empresa, res.datos);
    $("#cotizaciones").innerHTML = renderCotizaciones(res.datos.cotizaciones);
  }

  const form = $<HTMLFormElement>("#filtros-cotizaciones");
  form.addEventListener("input", () => {
    Object.assign(filtrosCotizaciones, campos(form));
    void cargar();
  });
  form.addEventListener("submit", (e) => e.preventDefault());
  await cargar();
}

/** Detalle de solo lectura y marca de aceptada (RN-07.13, RN-07.14). */
async function pintarCotizacion(folio: string, actual: number): Promise<void> {
  const url = `/cotizaciones/${encodeURIComponent(folio)}`;
  const res = await api<{ cotizacion: Cotizacion; nombre_empresa?: string }>("GET", url);
  if (actual !== turno) return;
  if (!res.ok) {
    const fallo = res.status === 404 ? { errores: { general: "La cotización no existe." } } : res;
    return mostrarFallo(fallo, VOLVER_COTIZACIONES);
  }
  marca(res.datos.nombre_empresa, res.datos);

  const mostrar = (c: Cotizacion) => {
    vista.innerHTML = vistaCotizacion(c);
    const form = document.querySelector<HTMLFormElement>("#form-aceptar");
    if (!form) return;
    alEnviar(form, async () => {
      const ok = await guardar<{ cotizacion: Cotizacion }>(form, () => api("PATCH", url, { estado: "aceptada" }));
      if (!ok || actual !== turno) return;
      mostrar(ok.cotizacion);
      confirmar(`${c.folio} marcada como aceptada.`);
    });
  };
  mostrar(res.datos.cotizacion);
}

/** Ajuste desde la lista, en una ventana sobre la pantalla (RN-07.10). */
function abrirAjuste(producto: Producto, alGuardar: () => unknown): void {
  dialogo.innerHTML =
    `<h3>${esc(producto.nombre)}</h3>${formularioAjuste(producto)}` +
    `<button class="btn" type="button" data-accion="cerrar">Cancelar</button>`;
  conectarAjuste($<HTMLFormElement>("form", dialogo), () => {
    dialogo.close();
    alGuardar();
  });
  $('[data-accion="cerrar"]', dialogo).addEventListener("click", () => dialogo.close());
  dialogo.showModal();
}

function conectarAjuste(form: HTMLFormElement, alGuardar: () => void): void {
  alEnviar(form, async () => {
    const ok = await guardar(form, () => api("POST", `/productos/${form.dataset.sku}/ajustes`, datosAjuste(campos(form))));
    if (!ok) return;
    confirmar("Existencia actualizada.");
    alGuardar();
  });
}

async function subirImagen(sku: string, archivo: File): Promise<Respuesta> {
  const datos = new FormData();
  datos.append("imagen", archivo);
  return api("PUT", `/productos/${sku}/imagen`, datos);
}

const archivoDe = (form: HTMLFormElement) => form.querySelector<HTMLInputElement>('input[type="file"]')?.files?.[0];

function pintarNuevo(lista: Lista): void {
  const { unidades, categorias } = lista;
  const extras = extrasDe(lista);
  vista.innerHTML =
    `<a href="/admin" data-link>← Productos</a><h2>Nuevo producto</h2>` + formularioProducto(null, unidades, categorias, extras);
  const form = $<HTMLFormElement>("#form-producto");
  alEnviar(form, async () => {
    const creado = await guardar<Guardado>(form, () => api("POST", "/productos", datosProducto(campos(form), true, extras)));
    if (!creado) return;
    const { sku } = creado.producto;
    const archivo = archivoDe(form);
    const imagen = archivo ? await subirImagen(sku, archivo) : null;
    confirmar(
      imagen && !imagen.ok
        ? `Producto creado, pero la imagen no se guardó: ${Object.values(imagen.errores).join(" ")}`
        : [`Producto ${sku} creado.`, ...Object.values(creado.avisos ?? {})].join(" "),
    );
    ir(`/admin/productos/${sku}`, true);
  });
}

async function pintarProducto(sku: string, datosLista: Lista, actual: number): Promise<void> {
  const { unidades, categorias } = datosLista;
  const extras = extrasDe(datosLista);
  const res = await api<Detalle>("GET", `/productos/${encodeURIComponent(sku)}`);
  if (actual !== turno) return;
  if (!res.ok) return mostrarFallo(res.status === 404 ? { errores: { general: "El producto no existe." } } : res);
  const { producto, tramos, historial } = res.datos;

  vista.innerHTML =
    `<a href="/admin" data-link>← Productos</a><h2>${esc(producto.sku)} · <span id="nombre">${esc(producto.nombre)}</span></h2>` +
    formularioProducto(producto, unidades, categorias, extras) +
    `<div id="seccion-imagen">${seccionImagen(producto)}</div>` +
    seccionTramos(tramos) +
    `<section class="panel"><h3>Inventario</h3><div id="seccion-ajuste">${formularioAjuste(producto)}</div>` +
    `<h3>Historial</h3><div id="historial">${renderHistorial(historial)}</div></section>`;

  // Cada sección se repinta sola para no perder lo que se esté editando en las demás.
  const form = $<HTMLFormElement>("#form-producto");
  alEnviar(form, async () => {
    const ok = await guardar<Guardado>(form, () => api("PATCH", `/productos/${sku}`, datosProducto(campos(form), false, extras)));
    if (!ok) return;
    $("#nombre").textContent = ok.producto.nombre;
    $('[data-aviso="sinonimos"]', form).textContent = ok.avisos?.sinonimos ?? "";
    confirmar("Cambios guardados.");
  });

  function conectarImagen(): void {
    const formImagen = $<HTMLFormElement>("#form-imagen");
    const repintar = (imagen_url: string | null) => {
      producto.imagen_url = imagen_url;
      $("#seccion-imagen").innerHTML = seccionImagen(producto);
      conectarImagen();
    };
    alEnviar(formImagen, async () => {
      const archivo = archivoDe(formImagen);
      if (!archivo) return mostrarErrores(formImagen, { imagen: "Elige una imagen." });
      const ok = await guardar(formImagen, () => subirImagen(sku, archivo));
      if (!ok) return;
      repintar((ok as { imagen_url: string }).imagen_url);
      confirmar("Imagen guardada.");
    });
    formImagen.querySelector('[data-accion="quitar-imagen"]')?.addEventListener("click", async () => {
      const r = await api("DELETE", `/productos/${sku}/imagen`);
      if (!r.ok) return mostrarErrores(formImagen, r.errores);
      repintar(null);
      confirmar("Imagen quitada.");
    });
  }
  conectarImagen();

  const formTramos = $<HTMLFormElement>("#form-tramos");
  const lista = $("#tramos", formTramos);
  formTramos.addEventListener("click", (e) => {
    const accion = (e.target as Element).closest<HTMLElement>("button[data-accion]");
    if (accion?.dataset.accion === "agregar-tramo") lista.insertAdjacentHTML("beforeend", filaTramo());
    if (accion?.dataset.accion === "quitar-tramo") accion.closest(".tramo")?.remove();
  });
  alEnviar(formTramos, async () => {
    const filas = [...formTramos.querySelectorAll(".tramo")].map(campos);
    const ok = await guardar<{ tramos: Tramo[] }>(formTramos, () =>
      api("PUT", `/productos/${sku}/tramos`, datosTramos(filas)),
    );
    if (!ok) return;
    lista.innerHTML = ok.tramos.map(filaTramo).join("");
    confirmar("Tramos guardados.");
  });

  function refrescarInventario(): void {
    void api<Detalle>("GET", `/productos/${sku}`).then((r) => {
      if (actual !== turno || !r.ok) return;
      $("#seccion-ajuste").innerHTML = formularioAjuste(r.datos.producto);
      $("#historial").innerHTML = renderHistorial(r.datos.historial);
      conectarAjuste($<HTMLFormElement>("#seccion-ajuste form"), refrescarInventario);
    });
  }
  conectarAjuste($<HTMLFormElement>("#seccion-ajuste form"), refrescarInventario);
}

document.addEventListener("click", (e) => {
  const enlace = (e.target as Element).closest<HTMLAnchorElement>("a[data-link]");
  if (!enlace || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  ir(enlace.getAttribute("href")!);
});
window.addEventListener("popstate", () => void pintar());

$("#btn-salir").addEventListener("click", async () => {
  const res = await api("POST", "/logout");
  // Con 401 la sesión ya no existía y `alSinSesion` llevó al login.
  if (res.ok) ir("/admin/login", true);
  else if (res.status !== 401) confirmar(Object.values(res.errores).join(" "));
});

void pintar();
