// Datos de prueba compartidos por la página y el PDF: Ejemplo A de SPEC-02.
import { vi } from "vitest";
import { calcularCotizacion, type ReglaPrecio } from "@paula/agent";
import type { CotizacionPublica, CotizacionPublicaRepo } from "@paula/db";

export const TOKEN = "Ab3_dEf6-hIj9KlMnOpQrS"; // 22 caracteres
export const HOY = "2026-12-13";
export const CORREO = "dario.cliente@yopmail.com";

/** Ejemplo A de SPEC-02, con los montos que emitiría el motor de precios. */
export function ejemploA(cambios: Partial<CotizacionPublica> = {}): CotizacionPublica {
  const regla = (sku: string, cantidad_min: number, pct: string): ReglaPrecio => ({
    sku, cantidad_min, pct, tipo: "volumen", activa: true, vigente_desde: null, vigente_hasta: null,
  });
  const calc = calcularCotizacion(
    [
      { sku: "CEM-001", cantidad: 20, precio_unitario: "9.75" },
      { sku: "ACE-001", cantidad: 50, precio_unitario: "4.20" },
    ],
    [regla("CEM-001", 20, "0.05"), regla("ACE-001", 50, "0.07")],
    { iva_pct: "0.13" },
    HOY,
  );
  const datos = [
    { nombre: "Cemento gris 42.5 kg", unidad: "saco", categoria: "Cemento y concreto", imagen_url: null },
    { nombre: "Varilla 3/8", unidad: "unidad", categoria: "Acero y varilla", imagen_url: "https://img.test/ACE-001.webp" },
  ];
  return {
    folio: "COT-2026-0007",
    fecha: "2026-12-13T02:30:00.000Z", // 12 de diciembre en El Salvador
    estado: "enviada",
    vigente_hasta: "2026-12-27",
    cliente: "Darío <b>",
    empresa: "Constructora Sol",
    correo: CORREO,
    subtotal_neto: calc.subtotal_neto,
    iva: calc.iva,
    iva_pct: "0.1300",
    moneda: "USD",
    impuesto_nombre: "IVA",
    total: calc.total,
    lineas: calc.lineas.map((l, i) => ({
      ...datos[i]!,
      sku: l.sku,
      cantidad: l.cantidad.toFixed(2),
      precio_unitario: l.precio_unitario,
      pct_descuento: Number(l.pct_descuento).toFixed(4),
      descuento: l.descuento,
      neto: l.neto,
      sujeto_disponibilidad: false,
    })),
    ...cambios,
  };
}

export function repo(c: CotizacionPublica): CotizacionPublicaRepo {
  return {
    obtener: vi.fn(async (token: string) => (token === TOKEN ? structuredClone(c) : null)),
    empresa: async () => ({
      nombre: "Materiales Horizonte",
      telefono: "+503 2200-0000",
      correo: "ventas.materialeshorizonte@yopmail.com",
    }),
  };
}
