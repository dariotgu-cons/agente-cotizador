// SPEC-10 en el seed y la migración (CA-10.2, CA-10.7, CA-10.9, RN-10.11).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PaqueteCargado } from "@paula/vertical";
import { convertirPrecio, productosDePaquete, verificarMoneda } from "../seed/data.js";

describe("SPEC-10 seed", () => {
  it("CA-10.2: tasa 17.25 convierte CEM-001 a 168.19 y ACE-001 a 72.45, mitad hacia arriba", () => {
    expect(convertirPrecio("9.75", "17.25")).toBe("168.19");
    expect(convertirPrecio("4.20", "17.25")).toBe("72.45");
    expect(convertirPrecio("0.50", "1.01")).toBe("0.51"); // 0.505 sube
  });

  it("CA-10.2: el catálogo del paquete se convierte con la tasa; sin tasa queda igual", () => {
    const fila = (sku: string, precio: string) => ({
      valores: {
        sku, nombre: sku, descripcion: "", categoria: "c", unidad: "u", precio_base: precio, cantidad_minima: "1",
        multiplo: "1", permite_decimal: "false", sinonimos: "", existencia: "1", existencia_minima: "1", imagen_url: "x",
      },
    });
    const paquete = (tasa: string | null) =>
      ({ catalogo: [fila("CEM-001", "9.75")], config: { tasa_conversion: tasa } }) as unknown as PaqueteCargado;
    expect(productosDePaquete(paquete("17.25"))[0]!.precio_base).toBe("168.19");
    expect(productosDePaquete(paquete(null))[0]!.precio_base).toBe("9.75");
  });

  it("precio convertido que da 0.00 se rechaza", () => {
    expect(() => convertirPrecio("0.01", "0.1")).toThrow(/0\.00/);
  });

  it("CA-10.7: base con cotizaciones en otra moneda: el seed falla; sin cotizaciones o misma moneda pasa", () => {
    expect(() => verificarMoneda("USD", "MXN", true)).toThrow(/cotizaciones en USD/);
    expect(() => verificarMoneda("USD", "MXN", false)).not.toThrow();
    expect(() => verificarMoneda("USD", "USD", true)).not.toThrow();
    expect(() => verificarMoneda(undefined, "MXN", true)).not.toThrow();
  });

  it("CA-10.9: la migración llena USD e IVA en las cotizaciones existentes", () => {
    const dir = join(import.meta.dirname, "..", "drizzle");
    const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    expect(sql).toMatch(/"moneda" text DEFAULT 'USD' NOT NULL/);
    expect(sql).toMatch(/"impuesto_nombre" text DEFAULT 'IVA' NOT NULL/);
  });
});

describe("T-7.1 construccion-mx", () => {
  it("CA-10.2: la variante valida y siembra CEM-001 en 168.19 con MXN", async () => {
    const { validarPaquete } = await import("@paula/vertical");
    const { errores, paquete } = validarPaquete("construccion-mx");
    expect(errores).toEqual([]);
    expect(paquete!.config.region.moneda).toBe("MXN");
    expect(paquete!.config.region.impuesto.pct).toBe("0.16");
    const cem = productosDePaquete(paquete!).find((p) => p.sku === "CEM-001");
    expect(cem!.precio_base).toBe("168.19");
  });
});
