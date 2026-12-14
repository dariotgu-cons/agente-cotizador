// SPEC-10: monedas, impuesto y zona horaria (CA-10.1, CA-10.4, CA-10.5, CA-10.6, CA-10.8).
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../src/prompt.js";
import { calcularCotizacion, type ReglaPrecio } from "../src/pricing.js";
import { CODIGOS_MONEDA, fechaEnZona, formatearDinero, notaPrecios } from "../src/monedas.js";

const regla = (sku: string, cantidad_min: number, pct: string, vigente_hasta: string | null = null): ReglaPrecio => ({
  sku, cantidad_min, pct, tipo: "volumen", activa: true, vigente_desde: null, vigente_hasta,
});

describe("SPEC-10", () => {
  it("tabla única: las 9 monedas de RN-10.2", () => {
    expect(CODIGOS_MONEDA).toEqual(["USD", "MXN", "GTQ", "HNL", "NIO", "CRC", "DOP", "PEN", "COP"]);
  });

  it("CA-10.1: Ejemplo A-MX da IVA 1050.32 y total 7614.85", () => {
    const r = calcularCotizacion(
      [
        { sku: "CEM-001", cantidad: 20, precio_unitario: "168.19" },
        { sku: "ACE-001", cantidad: 50, precio_unitario: "72.45" },
      ],
      [regla("CEM-001", 20, "0.05"), regla("ACE-001", 50, "0.07")],
      { iva_pct: "0.16" },
      "2026-12-13",
    );
    expect([r.subtotal_neto, r.iva, r.total]).toEqual(["6564.53", "1050.32", "7614.85"]);
    expect(formatearDinero(r.total, "MXN")).toBe("$7,614.85");
  });

  it("CA-10.4: CRC muestra ₡1.246,67; otras monedas según la tabla", () => {
    expect(formatearDinero("1246.67", "CRC")).toBe("₡1.246,67");
    expect(formatearDinero("1246.67", "GTQ")).toBe("Q1,246.67");
    expect(formatearDinero("1246.67", "COP")).toBe("$1.246,67");
    expect(formatearDinero("1246.67", "PEN")).toBe("S/1,246.67");
    expect(formatearDinero("1246.6", "DOP")).toBe("RD$1,246.60");
  });

  it("RN-10.10: nota de precios con el nombre de la moneda", () => {
    expect(notaPrecios("MXN")).toBe("Precios en pesos mexicanos (MXN).");
  });

  it("CA-10.5 / CA-10.8: el prompt usa el impuesto y la moneda de la instancia", () => {
    const p = buildSystemPrompt({
      nombre_empresa: "Demo", max_lineas: 20, max_alternativas_agotado: 2, moneda: "HNL", impuesto_nombre: "ISV",
    });
    expect(p).toContain("ISV");
    expect(p).not.toMatch(/\bIVA\b/);
    expect(p).toContain("lempiras");
    expect(p).not.toContain("dólares");
    const mx = buildSystemPrompt({ nombre_empresa: "Demo", max_lineas: 20, max_alternativas_agotado: 2, moneda: "MXN" });
    expect(mx).toContain("pesos con diecinueve centavos");
    expect(mx).not.toContain("dólares");
  });

  it("CA-10.6: a las 23:30 del 31 de dic en México el folio usa ese año y la regla del día aplica", () => {
    const ahora = new Date("2027-01-01T05:30:00Z"); // 23:30 en Ciudad de México (UTC-6)
    const hoy = fechaEnZona("America/Mexico_City", ahora);
    expect(hoy).toBe("2026-12-31");
    expect(Number(hoy.slice(0, 4))).toBe(2026);
    const r = calcularCotizacion(
      [{ sku: "CEM-001", cantidad: 20, precio_unitario: "100.00" }],
      [regla("CEM-001", 20, "0.05", "2026-12-31")],
      { iva_pct: "0.16" },
      hoy,
    );
    expect(r.lineas[0]!.pct_descuento).not.toBe("0.0000");
    expect(r.lineas[0]!.descuento).toBe("100.00");
    expect(fechaEnZona("America/El_Salvador", ahora)).toBe("2026-12-31");
    expect(fechaEnZona("Asia/Tokyo", ahora)).toBe("2027-01-01");
  });
});
