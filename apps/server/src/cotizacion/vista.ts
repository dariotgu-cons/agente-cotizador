// Contenido de una cotización ya formateado para mostrar (SPEC-05 RN-05.4 a RN-05.11): lo usa la página
// pública y el PDF (RN-05.12) para que digan lo mismo. Los montos llegan emitidos como
// string decimal y aquí solo se formatean, nunca se calculan (reglas duras 1 y 2).
import { fechaEnZona, formatearDinero, imagenProducto, notaPrecios } from "@paula/agent";
import type { CotizacionPublica, DatosEmpresa, EstadoEmitida } from "@paula/db";
import { estadoEfectivo } from "./estado.js";

export interface LineaVistaPublica {
  sku: string;
  nombre: string;
  /** Cantidad y unidad. */
  cantidad: string;
  precio_unitario: string;
  /** % y monto del descuento por volumen, o null. */
  descuento: string | null;
  total: string;
  sujeto_disponibilidad: boolean;
  imagen_url: string | null;
}

export interface VistaCotizacion {
  empresa: DatosEmpresa;
  folio: string;
  /** ISO 4217 de la cotización (RN-10.4): "Total (MXN)" (RN-10.10). */
  moneda: string;
  emitida: string;
  vigente_hasta: string | null;
  estado: EstadoEmitida;
  /** Solo si está vencida (RN-05.11). */
  aviso: string | null;
  cliente: { nombre: string | null; empresa: string | null; correo: string | null };
  lineas: LineaVistaPublica[];
  subtotal_neto: string;
  iva_etiqueta: string;
  iva: string;
  total: string;
  /** Notas fijas del pie (RN-05.8). */
  notas: string[];
}

/** Formato de la moneda de la cotización (RN-10.9). */
export const formatoDinero = formatearDinero;

const sinCeros = (decimal: string) => (decimal.includes(".") ? decimal.replace(/\.?0+$/, "") : decimal);

/** "0.0750" → "7.5%", moviendo el punto sobre el string (sin flotantes). */
export function formatoPorcentaje(fraccion: string): string {
  const [ent = "0", dec = ""] = fraccion.split(".");
  const d = dec.padEnd(2, "0");
  const entero = (ent + d.slice(0, 2)).replace(/^0+(?=\d)/, "");
  return `${sinCeros(`${entero}.${d.slice(2) || "0"}`)}%`;
}

/** `d***@gmail.com` (RN-05.5). */
export function enmascararCorreo(correo: string): string {
  const arroba = correo.lastIndexOf("@");
  return arroba > 0 ? `${correo[0]}***${correo.slice(arroba)}` : "***";
}

export function vistaCotizacion(c: CotizacionPublica, empresa: DatosEmpresa, hoy: string): VistaCotizacion {
  const estado = estadoEfectivo(c, hoy);
  const notas = [notaPrecios(c.moneda) + (c.vigente_hasta ? ` Cotización válida hasta ${c.vigente_hasta}.` : "")];
  if (c.lineas.some((l) => l.sujeto_disponibilidad)) {
    notas.push("Las cantidades sujetas a disponibilidad las confirma un asesor antes de facturar.");
  }
  return {
    empresa,
    folio: c.folio,
    moneda: c.moneda,
    emitida: fechaEnZona(empresa.zona_horaria, new Date(c.fecha)),
    vigente_hasta: c.vigente_hasta,
    estado,
    aviso:
      estado === "vencida" && c.vigente_hasta
        ? `Esta cotización venció el ${c.vigente_hasta}; los precios pueden haber cambiado`
        : null,
    cliente: { nombre: c.cliente, empresa: c.empresa, correo: c.correo ? enmascararCorreo(c.correo) : null },
    lineas: c.lineas.map((l) => ({
      sku: l.sku,
      nombre: l.nombre,
      cantidad: `${sinCeros(l.cantidad)} ${l.unidad}`,
      precio_unitario: formatoDinero(l.precio_unitario, c.moneda),
      descuento: /[1-9]/.test(l.descuento) ? `${formatoPorcentaje(l.pct_descuento)} (-${formatoDinero(l.descuento, c.moneda)})` : null,
      total: formatoDinero(l.neto, c.moneda),
      sujeto_disponibilidad: l.sujeto_disponibilidad,
      imagen_url: imagenProducto(l.imagen_url, l.categoria),
    })),
    subtotal_neto: formatoDinero(c.subtotal_neto, c.moneda),
    iva_etiqueta: c.iva_pct ? `${c.impuesto_nombre} ${formatoPorcentaje(c.iva_pct)}` : c.impuesto_nombre,
    iva: formatoDinero(c.iva, c.moneda),
    total: formatoDinero(c.total, c.moneda),
    notas,
  };
}
