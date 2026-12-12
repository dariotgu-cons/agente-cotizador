import { describe, expect, it } from "vitest";
import { calcularCotizacion, redondearMitadArriba, type ReglaPrecio } from "../src/pricing.js";

const config = { iva_pct: "0.13" };
const hoy = "2026-12-11";
const vol = (sku: string, min: number, pct: string, extra: Partial<ReglaPrecio> = {}): ReglaPrecio => ({
  sku, tipo: "volumen", cantidad_min: min, pct, activa: true, vigente_desde: null, vigente_hasta: null, ...extra,
});
const reglas: ReglaPrecio[] = [
  vol("CEM-001", 20, "0.05"), vol("CEM-001", 100, "0.08"),
  vol("ACE-001", 20, "0.03"), vol("ACE-001", 50, "0.07"),
  vol("BLO-001", 500, "0.06"), vol("BLO-001", 1000, "0.10"),
];
const cem = (c: number, p = "9.75") => ({ sku: "CEM-001", cantidad: c, precio_unitario: p });

describe("cantidades decimales", () => {
  it("2.5 m3 a 98.00 y 1.125 a 0.95 (redondeo mitad arriba)", () => {
    const r = calcularCotizacion([{ sku: "CEM-004", cantidad: 2.5, precio_unitario: "98.00" }, { sku: "ELE-001", cantidad: 1.125, precio_unitario: "0.95" }], [], config, hoy);
    expect(r.lineas.map((l) => l.bruto)).toEqual(["245.00", "1.07"]); // 1.06875 -> 1.07
    expect(r.subtotal_neto).toBe("246.07");
  });
  it("tramo de volumen con cantidad decimal y rechazo de más de 3 decimales", () => {
    const rg = [vol("BLO-004", 2.5, "0.10")];
    expect(calcularCotizacion([{ sku: "BLO-004", cantidad: 2.5, precio_unitario: "22.00" }], rg, config, hoy).lineas[0]!.descuento).toBe("5.50");
    expect(calcularCotizacion([{ sku: "BLO-004", cantidad: 2.499, precio_unitario: "22.00" }], rg, config, hoy).lineas[0]!.descuento).toBe("0.00");
    expect(() => calcularCotizacion([{ sku: "X", cantidad: 1.0005, precio_unitario: "1.00" }], [], config, hoy)).toThrow();
  });
});

describe("calcularCotizacion", () => {
  it("CA-02.1 Ejemplo A", () => {
    const r = calcularCotizacion([cem(20), { sku: "ACE-001", cantidad: 50, precio_unitario: "4.20" }], reglas, config, hoy);
    expect(r.lineas.map((l) => [l.descuento, l.neto])).toEqual([["9.75", "185.25"], ["14.70", "195.30"]]);
    expect(r.subtotal_neto).toBe("380.55");
    expect(r.iva).toBe("49.47");
    expect(r.total).toBe("430.02");
  });
  it("CA-02.2 Ejemplo B", () => {
    const r = calcularCotizacion([{ sku: "BLO-001", cantidad: 1200, precio_unitario: "0.85" }, cem(20)], reglas, config, hoy);
    expect(r.lineas[0]!.descuento).toBe("102.00");
    expect(r.subtotal_neto).toBe("1103.25");
    expect(r.iva).toBe("143.42");
    expect(r.total).toBe("1246.67");
  });
  it("CA-02.3 tramos en el límite", () => {
    const pct = (c: number) => calcularCotizacion([cem(c)], reglas, config, hoy).lineas[0]!.pct_descuento;
    expect(pct(19)).toBe("0");
    expect(pct(20)).toBe("0.05");
    expect(pct(100)).toBe("0.08");
  });
  it("CA-02.4 regla vencida, futura o inactiva se ignora", () => {
    const v = [vol("CEM-001", 20, "0.05", { vigente_hasta: "2026-12-10" })];
    expect(calcularCotizacion([cem(20)], v, config, hoy).lineas[0]!.descuento).toBe("0.00");
    const f = [vol("CEM-001", 20, "0.05", { vigente_desde: "2026-12-12" })];
    expect(calcularCotizacion([cem(20)], f, config, hoy).lineas[0]!.descuento).toBe("0.00");
    const i = [vol("CEM-001", 20, "0.05", { activa: false })];
    expect(calcularCotizacion([cem(20)], i, config, hoy).lineas[0]!.descuento).toBe("0.00");
    const ok = [vol("CEM-001", 20, "0.05", { vigente_desde: hoy, vigente_hasta: hoy })];
    expect(calcularCotizacion([cem(20)], ok, config, hoy).lineas[0]!.descuento).toBe("9.75");
  });
  it("CA-02.5 redondeo mitad hacia arriba", () => {
    expect(redondearMitadArriba("0.125")).toBe("0.13");
    expect(redondearMitadArriba("0.124")).toBe("0.12");
    expect(redondearMitadArriba("2")).toBe("2.00");
  });
  it("CA-02.6 precio congelado en la línea", () => {
    const r = calcularCotizacion([cem(1, "9.75")], reglas, config, hoy);
    expect(r.lineas[0]!.precio_unitario).toBe("9.75");
  });
  it("CA-02.8 sin aritmética flotante", () => {
    const r = calcularCotizacion([{ sku: "X", cantidad: 3, precio_unitario: "0.10" }], [], config, hoy);
    expect(r.lineas[0]!.bruto).toBe("0.30");
    expect(r.total).toBe("0.34");
  });
});
