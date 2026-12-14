// Modelo de vista puro (sin DOM): estados, eventos del servidor y formato. SPEC-03 RN-03.4/RN-03.15; SPEC-04 RN-04.10 a RN-04.13.

import { formatearDinero } from "../../../../packages/agent/src/monedas.js";
import { fijarRegion, porcentaje, region } from "../admin/model.js";
import { AGENTE } from "../marca.js";

export type UiState ="inicio" | "conectando" | "escuchando" | "hablando" | "error" | "fin";

export interface LineaVista {
  sku: string;
  nombre: string;
  unidad: string;
  cantidad: number;
  precio_unitario: string;
  neto: string;
  pct_descuento: string;
  sujeto_disponibilidad: boolean;
  imagen_url: string | null;
}

export interface CotizacionVista {
  lineas: LineaVista[];
  subtotal_neto: string;
  iva: string;
  total: string;
}

export interface TarjetaVista {
  sku: string;
  nombre: string;
  precio_unitario: string;
  imagen_url: string | null;
}

export const MAX_TARJETAS = 3; // RN-04.12
export const RESALTE_MS = 2000; // RN-04.13

const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** Montos llegan como string decimal del servidor; solo se formatean, nunca se calculan (reglas duras 1 y 2). */
export function formatMoney(amount: string, moneda: string = region.moneda): string {
  return formatearDinero(amount, moneda);
}

export function formatCantidad(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
}

/** Etiqueta "-N% por volumen" (RN-04.10) o null si no hay descuento. `pct` llega como fracción: "0.05" es 5%. */
export function etiquetaDescuento(pct: string): string | null {
  if (!/^\d+(\.\d+)?$/.test(pct) || !/[1-9]/.test(pct)) return null;
  return `-${porcentaje(pct)}% por volumen`;
}

/** Hasta 3 tarjetas; descarta cualquier campo de existencias (RN-04.12, RN-06.12, CA-04.7). */
export function parseTarjetas(productos: unknown): TarjetaVista[] {
  if (!Array.isArray(productos)) return [];
  return productos.slice(0, MAX_TARJETAS).map((p) => {
    const r = rec(p);
    return {
      sku: str(r.sku),
      nombre: str(r.nombre),
      precio_unitario: str(r.precio_unitario),
      imagen_url: typeof r.imagen_url === "string" ? r.imagen_url : null,
    };
  });
}

export function parseCotizacion(raw: unknown): CotizacionVista {
  const r = rec(raw);
  const t = rec(r.totales);
  const lineas = Array.isArray(r.lineas) ? r.lineas : [];
  fijarRegion(r); // moneda e impuesto_nombre de la instancia (SPEC-10)
  return {
    lineas: lineas.map((l) => {
      const x = rec(l);
      return {
        sku: str(x.sku),
        nombre: str(x.nombre),
        unidad: str(x.unidad),
        cantidad: typeof x.cantidad === "number" ? x.cantidad : Number(x.cantidad) || 0,
        precio_unitario: str(x.precio_unitario, "0.00"),
        neto: str(x.neto, "0.00"),
        pct_descuento: str(x.pct_descuento, "0"),
        sujeto_disponibilidad: x.sujeto_disponibilidad === true,
        imagen_url: typeof x.imagen_url === "string" ? x.imagen_url : null,
      };
    }),
    subtotal_neto: str(t.subtotal_neto ?? r.subtotal_neto, "0.00"),
    iva: str(t.iva ?? r.iva, "0.00"),
    total: str(t.total ?? r.total, "0.00"),
  };
}

/** SKUs agregados o con cantidad cambiada respecto a la cotización previa (RN-04.13). */
export function lineasCambiadas(prev: CotizacionVista | null, next: CotizacionVista): string[] {
  const antes = new Map((prev?.lineas ?? []).map((l) => [l.sku, l.cantidad]));
  return next.lineas.filter((l) => antes.get(l.sku) !== l.cantidad).map((l) => l.sku);
}

/** Lo que muestra el área de imagen de materiales (RN-04.21). */
export type Visor =
  | { tipo: "reposo" }
  | { tipo: "sugerencias"; tarjetas: TarjetaVista[] }
  | { tipo: "material"; sku: string; nombre: string; imagen_url: string | null };

export const VISOR_REPOSO: Visor = { tipo: "reposo" };
export const TEXTO_VISOR_REPOSO = "Aquí verás los materiales que pidas";

export function visorTrasSugerencias(actual: Visor, tarjetas: TarjetaVista[]): Visor {
  return tarjetas.length ? { tipo: "sugerencias", tarjetas } : actual;
}

const material = ({ sku, nombre, imagen_url }: LineaVista): Visor => ({ tipo: "material", sku, nombre, imagen_url });

/** Último material agregado o cambiado; si el que se veía se quitó, el último que quede. */
export function visorTrasCotizacion(actual: Visor, prev: CotizacionVista | null, next: CotizacionVista): Visor {
  const cambiadas = new Set(lineasCambiadas(prev, next));
  const cambiada = next.lineas.filter((l) => cambiadas.has(l.sku)).at(-1);
  if (cambiada) return material(cambiada);
  if (actual.tipo !== "material" || next.lineas.some((l) => l.sku === actual.sku)) return actual;
  const ultima = next.lineas.at(-1);
  return ultima ? material(ultima) : VISOR_REPOSO;
}

/** Validación de formato del correo escrito en pantalla (RN-03.15, CA-03.13). */
export function esCorreoValido(correo: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.trim());
}

export const ESTADO_TEXTO: Record<UiState, string> = {
  inicio: "Listo para empezar",
  conectando: `Conectando con ${AGENTE}…`,
  escuchando: "Te escucho",
  hablando: `${AGENTE} está hablando`,
  error: "Se perdió la conexión",
  fin: "Conversación terminada",
};

export const TEXTO_SILENCIADO = "Micrófono apagado"; // RN-03.20
export const TEXTO_SOLO_TEXTO = `Escríbele a ${AGENTE}`; // RN-03.17, RN-03.24

/** Texto y aspecto del botón de micrófono (RN-03.20, RN-03.17). */
export function vistaMicrofono(sinMic: boolean, silenciado: boolean): { texto: string; apagado: boolean } {
  if (sinMic) return { texto: "Sin micrófono", apagado: true };
  return silenciado ? { texto: TEXTO_SILENCIADO, apagado: true } : { texto: "Micrófono activo", apagado: false };
}

/** Lo que envía el botón "Hablar con una asesora" por el contrato de texto (RN-03.26). */
export const TEXTO_ASESORA = "Quiero hablar con una asesora";

/** Lo que envía el botón "Confirmar cotización" por el contrato de texto (RN-04.18a). */
export const TEXTO_CONFIRMAR = "Sí, confirmo la cotización.";

/** "no" o "cambiar" devuelven a la edición: se retira el botón de confirmar (RN-04.18a). */
export function esRechazo(texto: string): boolean {
  return /^\W*(no|cambiar|cambia)(?![\p{L}\p{N}])/iu.test(texto);
}

export const AVISO_TRANSCRIPCION = "La conversación se transcribe para preparar tu cotización"; // RN-03.4
