// Modelo puro del panel (sin DOM): rutas, formato y datos que viajan a la API de SPEC-07.
// Montos y cantidades son siempre strings decimales: aquí no se calcula con ellos.
// Tabla de monedas única (SPEC-10 RN-10.2): módulo sin dependencias, compartido con el servidor.
import {
  fechaEnZona, formatearDinero, IMPUESTO_POR_DEFECTO, MONEDA_POR_DEFECTO, ZONA_HORARIA_POR_DEFECTO,
} from "../../../../packages/agent/src/monedas.js";

/** Moneda, impuesto y zona de la instancia; el servidor los manda y aquí solo se muestran (RN-10.3). */
export const region = {
  moneda: MONEDA_POR_DEFECTO,
  impuesto_nombre: IMPUESTO_POR_DEFECTO,
  zona_horaria: ZONA_HORARIA_POR_DEFECTO,
};

export function fijarRegion(r: { moneda?: unknown; impuesto_nombre?: unknown; zona_horaria?: unknown } | undefined): void {
  if (!r) return;
  for (const k of ["moneda", "impuesto_nombre", "zona_horaria"] as const) {
    if (typeof r[k] === "string" && r[k]) region[k] = r[k];
  }
}

export interface Producto {
  sku: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
  unidad: string;
  precio_base: string;
  cantidad_minima: string;
  multiplo: string;
  permite_decimal: boolean;
  sinonimos: string[];
  atributos?: Record<string, string | number | boolean>;
  codigos?: string[];
  activo: boolean;
  imagen_url: string | null;
  existencia: string;
  existencia_minima: string;
  estado: "agotado" | "bajo" | "disponible";
}

export interface Tramo {
  cantidad_min: string;
  /** En porcentaje: "5.00" es 5%. */
  porcentaje: string;
  activa: boolean;
  vigente_desde: string | null;
  vigente_hasta: string | null;
}

export interface Movimiento {
  fecha: string;
  existencia_anterior: string;
  existencia_nueva: string;
  motivo: string;
  origen: "panel" | "integracion";
}

export interface Filtros {
  q: string;
  categoria: string;
  estado: string;
  activo: string;
}

export interface CotizacionResumen {
  folio: string;
  fecha: string;
  cliente: string | null;
  empresa: string | null;
  total: string;
  /** ISO 4217 guardado en la cotización (RN-10.4). */
  moneda: string;
  estado: "enviada" | "aceptada" | "vencida";
  vigente_hasta: string | null;
  sujeto_disponibilidad: boolean;
}

export interface Cotizacion extends Omit<CotizacionResumen, "sujeto_disponibilidad"> {
  subtotal_neto: string;
  iva: string;
  /** Fracción decimal: "0.1300" es 13%. */
  iva_pct: string | null;
  impuesto_nombre: string;
  url_publica: string;
  lineas: {
    sku: string;
    nombre: string;
    unidad: string;
    cantidad: string;
    precio_unitario: string;
    bruto: string;
    pct_descuento: string;
    descuento: string;
    neto: string;
    sujeto_disponibilidad: boolean;
  }[];
  mensajes: { rol: "cliente" | "paula"; contenido: string; fecha: string }[];
}

export type Ruta =
  | { vista: "login" }
  | { vista: "lista" }
  | { vista: "nuevo" }
  | { vista: "producto"; sku: string }
  | { vista: "cotizaciones" }
  | { vista: "cotizacion"; folio: string };

export function ruta(pathname: string): Ruta {
  const [, , seccion, sku] = pathname.split("/");
  if (seccion === "login") return { vista: "login" };
  if (seccion === "cotizaciones") return sku ? { vista: "cotizacion", folio: decodeURIComponent(sku) } : { vista: "cotizaciones" };
  if (seccion !== "productos" || !sku) return { vista: "lista" };
  return sku === "nuevo" ? { vista: "nuevo" } : { vista: "producto", sku: decodeURIComponent(sku) };
}

export function dinero(decimal: string, moneda: string = region.moneda): string {
  return formatearDinero(decimal, moneda);
}

/** "35.00" → "35", "2.50" → "2.5". */
export const cantidad = (decimal: string): string =>
  decimal.includes(".") ? decimal.replace(/0+$/, "").replace(/\.$/, "") : decimal;

/** Fecha de emisión en la zona de la instancia, la misma con la que se calcula la vigencia (RN-10.7). */
export const fecha = (iso: string): string => fechaEnZona(region.zona_horaria, new Date(iso));

/** Fracción "0.0500" → "5" (%), moviendo el punto en el string. */
export function porcentaje(fraccion: string): string {
  const [entero = "0", dec = ""] = fraccion.split(".");
  const cifras = `${entero}${dec.padEnd(4, "0").slice(0, 4)}`;
  return cantidad(`${Number(cifras.slice(0, -2))}.${cifras.slice(-2)}`);
}

/** El teclado del celular puede escribir coma decimal. */
const numero = (s: string) => s.trim().replace(",", ".");

/** DEC-35: uno por línea o separados por coma; la coma entre dígitos ("1,5") no separa. */
export const listaSinonimos = (texto: string): string[] =>
  texto
    .split(/\n|,(?!\d)|(?<!\d),/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Atributo declarado por el paquete (SPEC-08 RN-08.14). */
export interface AtributoDef {
  clave: string;
  etiqueta: string;
  tipo: "texto" | "numero" | "booleano";
}

/** Lo que el paquete activo agrega al formulario de producto (RN-08.16, RN-08.17). */
export interface Extras {
  atributos: AtributoDef[];
  codigos: boolean;
}

export type CamposFormulario = Record<string, string | boolean>;

const texto = (v: string | boolean | undefined) => (typeof v === "string" ? v : "");

/** Códigos uno por línea o separados por coma. */
export const listaCodigos = (t: string): string[] => t.split(/\n|,/).map((s) => s.trim()).filter(Boolean);

/** Campo del formulario para un atributo: `atributo_<clave>`. */
export const campoAtributo = (clave: string) => `atributo_${clave}`;

export function datosProducto(c: CamposFormulario, alta: boolean, extras?: Extras): Record<string, unknown> {
  return {
    ...(alta ? { sku: texto(c.sku).trim().toUpperCase(), existencia: numero(texto(c.existencia)) } : {}),
    nombre: texto(c.nombre),
    descripcion: texto(c.descripcion),
    categoria: texto(c.categoria),
    unidad: texto(c.unidad),
    precio_base: numero(texto(c.precio_base)),
    cantidad_minima: numero(texto(c.cantidad_minima)),
    multiplo: numero(texto(c.multiplo)),
    existencia_minima: numero(texto(c.existencia_minima)),
    sinonimos: listaSinonimos(texto(c.sinonimos)),
    permite_decimal: c.permite_decimal === true,
    activo: c.activo === true,
    ...(extras?.codigos ? { codigos: listaCodigos(texto(c.codigos)) } : {}),
    ...(extras?.atributos.length
      ? {
          atributos: Object.fromEntries(
            extras.atributos.map((a) => [
              a.clave,
              a.tipo === "booleano" ? c[campoAtributo(a.clave)] === true : a.tipo === "numero" ? numero(texto(c[campoAtributo(a.clave)])) : texto(c[campoAtributo(a.clave)]),
            ]),
          ),
        }
      : {}),
  };
}

export const datosTramos = (filas: CamposFormulario[]) => ({
  tramos: filas.map((f) => ({
    cantidad_min: numero(texto(f.cantidad_min)),
    porcentaje: numero(texto(f.porcentaje)),
    activa: f.activa === true,
    vigente_desde: texto(f.vigente_desde) || null,
    vigente_hasta: texto(f.vigente_hasta) || null,
  })),
});

export const datosAjuste = (c: CamposFormulario) => ({
  modo: texto(c.modo),
  cantidad: numero(texto(c.cantidad)),
  motivo: texto(c.motivo),
});

export function queryFiltros(f: Filtros): string {
  const params = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== ""));
  return params.size ? `?${params}` : "";
}
