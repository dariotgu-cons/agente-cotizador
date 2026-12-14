// HTML de las pantallas del panel (SPEC-07). Funciones puras: todo texto externo pasa por `esc`.
import { esc } from "../ui/render.js";
import { AGENTE } from "../marca.js";
import { campoAtributo, cantidad, dinero, region, type AtributoDef, type Extras, type Filtros, type Movimiento, type Producto, type Tramo } from "./model.js";

const error = (campo: string) => `<small class="error" data-error="${campo}" role="alert"></small>`;

const ESTADOS = { disponible: "Disponible", bajo: "Bajo", agotado: "Agotado" } as const;

function opciones(lista: [valor: string, texto: string][], actual: string): string {
  return lista
    .map(([v, t]) => `<option value="${esc(v)}"${v === actual ? " selected" : ""}>${esc(t)}</option>`)
    .join("");
}

export function vistaLogin(): string {
  return `<form id="form-login" class="panel login" novalidate>
<h2>Entrar</h2>
<label>Contraseña<input name="password" type="password" autocomplete="current-password" required></label>
${error("password")}${error("general")}
<button class="btn btn--primario" type="submit">Entrar</button>
</form>`;
}

export function vistaLista(f: Filtros, categorias: string[]): string {
  return `<div class="titulo"><h2>Productos</h2><a class="btn btn--primario" href="/admin/productos/nuevo" data-link>Nuevo producto</a></div>
<form id="filtros" class="filtros" role="search">
<label class="filtros__q">Buscar por SKU o nombre<input name="q" type="search" value="${esc(f.q)}"></label>
<label>Categoría<select name="categoria">${opciones([["", "Todas"], ...categorias.map((c): [string, string] => [c, c])], f.categoria)}</select></label>
<label>Estado<select name="estado">${opciones([["", "Todos"], ...Object.entries(ESTADOS)], f.estado)}</select></label>
<label>Activo<select name="activo">${opciones([["", "Todos"], ["true", "Sí"], ["false", "No"]], f.activo)}</select></label>
</form>
<div id="productos" aria-live="polite"></div>`;
}

export function renderProductos(productos: Producto[]): string {
  if (productos.length === 0) return `<p class="vacio">No hay productos con esos filtros.</p>`;
  const celda = (label: string, contenido: string, cls = "") =>
    `<td data-label="${label}"${cls && ` class="${cls}"`}>${contenido}</td>`;
  const filas = productos
    .map((p) => {
      const sku = esc(p.sku);
      return (
        `<tr data-sku="${sku}">` +
        celda("SKU", sku) +
        celda("Nombre", `<a href="/admin/productos/${sku}" data-link>${esc(p.nombre)}</a>`) +
        celda("Categoría", esc(p.categoria)) +
        celda("Unidad", esc(p.unidad)) +
        celda("Precio base", dinero(p.precio_base), "num") +
        celda("Existencia", cantidad(p.existencia), "num") +
        celda("Estado", `<span class="estado estado--${p.estado}">${ESTADOS[p.estado]}</span>`) +
        celda("Activo", p.activo ? "Sí" : "No") +
        `<td class="acciones"><a class="btn" href="/admin/productos/${sku}" data-link>Editar</a>` +
        `<button class="btn" type="button" data-accion="ajustar">Ajustar existencia</button>` +
        `<button class="btn" type="button" data-accion="activo" data-activo="${p.activo}">${p.activo ? "Desactivar" : "Activar"}</button></td></tr>`
      );
    })
    .join("");
  const titulos = ["SKU", "Nombre", "Categoría", "Unidad", "Precio base", "Existencia", "Estado", "Activo", "Acciones"];
  return `<table class="tabla"><thead><tr>${titulos.map((t) => `<th scope="col">${t}</th>`).join("")}</tr></thead><tbody>${filas}</tbody></table>`;
}

/** Ajuste de existencia: fijar o sumar/restar, con motivo obligatorio (RN-07.10). */
export function formularioAjuste(p: Pick<Producto, "sku" | "existencia" | "unidad">): string {
  return `<form class="ajuste campos" data-sku="${esc(p.sku)}" novalidate>
<p class="ancho">Existencia actual: <strong>${cantidad(p.existencia)}</strong> (${esc(p.unidad)})</p>
<label>Forma de ajuste<select name="modo">${opciones([["fijar", "Fijar un valor nuevo"], ["sumar", "Sumar o restar"]], "fijar")}</select>${error("modo")}</label>
<label>Cantidad (con signo menos para restar)<input name="cantidad" type="text" inputmode="text" autocomplete="off">${error("cantidad")}</label>
<label class="ancho">Motivo<input name="motivo" type="text" maxlength="200" autocomplete="off" placeholder="Ej. Venta en tienda">${error("motivo")}</label>
<div class="ancho">${error("general")}<button class="btn btn--primario" type="submit">Guardar ajuste</button></div>
</form>`;
}

function atributoCampo(a: AtributoDef, valor: string | number | boolean | undefined): string {
  const name = campoAtributo(a.clave);
  const err = `<small class="error" data-error="atributos.${esc(a.clave)}" role="alert"></small>`;
  if (a.tipo === "booleano") {
    return `<label class="casilla"><input type="checkbox" name="${name}"${valor === true ? " checked" : ""}> ${esc(a.etiqueta)}${err}</label>`;
  }
  const tipo = a.tipo === "numero" ? 'type="text" inputmode="decimal"' : 'type="text" maxlength="200"';
  return `<label>${esc(a.etiqueta)}<input name="${name}" value="${esc(valor === undefined ? "" : String(valor))}" autocomplete="off" ${tipo}>${err}</label>`;
}

const AYUDA_SINONIMOS = () =>
  "Escribe cómo piden tus clientes este producto, uno por línea o separados por coma. Incluye nombres cortos y el vocabulario de tu región: " +
  `por ejemplo, para piedra triturada: grava, piedrín, ripio; para varilla: fierro. ${AGENTE} los usa al buscar.`;

/** Alta (`p` null) o edición: la edición no muestra SKU ni existencia (RN-07.7, RN-06.3). */
export function formularioProducto(p: Producto | null, unidades: string[], categorias: string[], extras?: Extras): string {
  const campo = (name: string, label: string, valor: string, extra = "", cls = "") =>
    `<label${cls && ` class="${cls}"`}>${label}<input name="${name}" value="${esc(valor)}" autocomplete="off" ${extra}>${error(name)}</label>`;
  const decimal = 'type="text" inputmode="decimal"';
  const casilla = (name: string, label: string, marcado: boolean) =>
    `<label class="casilla"><input type="checkbox" name="${name}"${marcado ? " checked" : ""}> ${label}${error(name)}</label>`;
  const lista = p && !unidades.includes(p.unidad) ? [...unidades, p.unidad] : unidades;
  return `<form id="form-producto" class="panel campos" novalidate>
${p ? "" : campo("sku", "SKU (formato CAT-NNN)", "", 'type="text" placeholder="CEM-001" autocapitalize="characters" maxlength="7"')}
${campo("nombre", "Nombre", p?.nombre ?? "", 'type="text" maxlength="160"', "ancho")}
${campo("precio_base", `Precio base (sin ${region.impuesto_nombre})`, p?.precio_base ?? "", decimal)}
<label>Unidad<select name="unidad">${opciones(lista.map((u): [string, string] => [u, u]), p?.unidad ?? lista[0] ?? "")}</select>${error("unidad")}</label>
${campo("categoria", "Categoría", p?.categoria ?? "", 'type="text" list="categorias" maxlength="80"')}
<datalist id="categorias">${categorias.map((c) => `<option value="${esc(c)}"></option>`).join("")}</datalist>
${campo("cantidad_minima", "Cantidad mínima", p?.cantidad_minima ?? "1", decimal)}
${campo("multiplo", "Múltiplo de venta", p?.multiplo ?? "1", decimal)}
${p ? "" : campo("existencia", "Existencia inicial", "0", decimal)}
${campo("existencia_minima", "Existencia mínima (aviso de stock bajo)", p?.existencia_minima ?? "10", decimal)}
<label class="ancho">Descripción<textarea name="descripcion" rows="2" maxlength="1000">${esc(p?.descripcion ?? "")}</textarea>${error("descripcion")}</label>
<label class="ancho">Sinónimos<textarea name="sinonimos" rows="4" aria-describedby="ayuda-sinonimos">${esc(p?.sinonimos.join("\n") ?? "")}</textarea>
<span id="ayuda-sinonimos" class="ayuda">${AYUDA_SINONIMOS()}</span><small class="aviso-campo" data-aviso="sinonimos"></small>${error("sinonimos")}</label>
${extras?.codigos ? `<label class="ancho">Códigos alternos<textarea name="codigos" rows="3" aria-describedby="ayuda-codigos">${esc(p?.codigos?.join("\n") ?? "")}</textarea>
<span id="ayuda-codigos" class="ayuda">Números de parte, OEM y equivalencias, uno por línea o separados por coma.</span>${error("codigos")}</label>` : ""}
${(extras?.atributos ?? []).map((a) => atributoCampo(a, p?.atributos?.[a.clave])).join("\n")}
${casilla("permite_decimal", "Permite cantidades con decimales", p?.permite_decimal ?? false)}
${casilla("activo", `Activo (${AGENTE} lo ofrece)`, p?.activo ?? true)}
${p ? "" : `<label class="ancho">Imagen (JPG, PNG o WebP)<input name="imagen" type="file" accept="image/jpeg,image/png,image/webp">${error("imagen")}</label>`}
<div class="ancho">${error("general")}<button class="btn btn--primario" type="submit">${p ? "Guardar cambios" : "Crear producto"}</button></div>
</form>`;
}

export function seccionImagen(p: Producto): string {
  const actual = p.imagen_url
    ? `<img class="foto-producto" src="${esc(p.imagen_url)}" alt="${esc(p.nombre)}">`
    : `<p class="vacio">Sin imagen.</p>`;
  return `<section class="panel"><h3>Imagen</h3>${actual}
<form id="form-imagen" class="campos" novalidate>
<label class="ancho">${p.imagen_url ? "Reemplazar imagen" : "Subir imagen"} (JPG, PNG o WebP)<input name="imagen" type="file" accept="image/jpeg,image/png,image/webp">${error("imagen")}</label>
<div class="ancho botones">${error("general")}<button class="btn btn--primario" type="submit">Subir imagen</button>
${p.imagen_url ? `<button class="btn" type="button" data-accion="quitar-imagen">Quitar imagen</button>` : ""}</div>
</form></section>`;
}

export function filaTramo(t?: Tramo): string {
  const campo = (name: string, label: string, valor: string, extra: string) =>
    `<label>${label}<input name="${name}" value="${esc(valor)}" ${extra}>${error(name)}</label>`;
  return `<li class="tramo campos">
${campo("cantidad_min", "Desde cantidad", t?.cantidad_min ?? "", 'type="text" inputmode="decimal"')}
${campo("porcentaje", "Descuento %", t?.porcentaje ?? "", 'type="text" inputmode="decimal"')}
${campo("vigente_desde", "Vigente desde", t?.vigente_desde ?? "", 'type="date"')}
${campo("vigente_hasta", "Vigente hasta", t?.vigente_hasta ?? "", 'type="date"')}
<label class="casilla"><input type="checkbox" name="activa"${(t?.activa ?? true) ? " checked" : ""}> Activo</label>
<button class="btn" type="button" data-accion="quitar-tramo">Quitar tramo</button>
</li>`;
}

export function seccionTramos(tramos: Tramo[]): string {
  return `<section class="panel"><h3>Tramos de volumen</h3>
<form id="form-tramos" novalidate>
<ul id="tramos" class="tramos">${tramos.map(filaTramo).join("")}</ul>
${error("tramos")}${error("general")}
<div class="botones"><button class="btn" type="button" data-accion="agregar-tramo">Agregar tramo</button>
<button class="btn btn--primario" type="submit">Guardar tramos</button></div>
</form></section>`;
}

/** Del más reciente al más antiguo, como lo entrega la API (RN-07.11). */
export function renderHistorial(historial: Movimiento[]): string {
  if (historial.length === 0) return `<p class="vacio">Sin movimientos.</p>`;
  return `<ul class="historial">${historial
    .map(
      (m) =>
        `<li><span class="ayuda">${esc(new Date(m.fecha).toLocaleString("es"))}${m.origen === "integracion" ? " · integración" : ""}</span>` +
        `<span><strong>${cantidad(m.existencia_anterior)} → ${cantidad(m.existencia_nueva)}</strong> ${esc(m.motivo)}</span></li>`,
    )
    .join("")}</ul>`;
}
