// Lo que el modelo lee de las tools de cotización (CA-04.9, DEC-04). Solo renombra; no calcula montos.
// Con `linea.neto` junto a `totales.total`, Paula dictaba el total acumulado como monto del producto.
// La pantalla no pasa por aquí: usa verCotizacion directamente.
import type { LineaSalida, Totales } from "./tools/cotizacion.js";

interface SalidaCotizacion {
  linea?: LineaSalida;
  lineas?: LineaSalida[];
  totales?: Totales;
  total?: string;
}

function vistaLinea({ neto, bruto: _bruto, ...resto }: LineaSalida) {
  return { ...resto, total_linea: neto };
}

export function vistaModelo(tool: string, salida: unknown): unknown {
  const { linea, lineas, totales, total, ...resto } = (salida ?? {}) as SalidaCotizacion & Record<string, unknown>;
  const totalFinal = totales?.total ?? total;
  return {
    ...resto,
    ...(linea ? { linea: vistaLinea(linea) } : {}),
    ...(lineas ? { lineas: lineas.map(vistaLinea) } : {}),
    // Subtotal e IVA solo en el resumen: tras cada cambio se dice únicamente el total (RN-04.3).
    ...(tool === "ver_cotizacion" && totales ? { subtotal_sin_iva: totales.subtotal_neto, iva: totales.iva } : {}),
    ...(totalFinal !== undefined ? { total_cotizacion_con_iva: totalFinal } : {}),
  };
}

/** La imagen no se envía al modelo (RN-01.12, DEC-21): se quita de `resultados`; el navegador usa la salida original. */
export function sinImagenes(salida: unknown): unknown {
  const resultados = (salida as { resultados?: unknown } | null)?.resultados;
  if (!Array.isArray(resultados)) return salida;
  return { ...(salida as object), resultados: resultados.map(({ imagen_url: _imagen, ...r }) => r) };
}
