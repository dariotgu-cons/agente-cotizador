import { describe, it, expect } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as s from "../src/schema.js";

const cols = (t: any) => Object.fromEntries(getTableConfig(t).columns.map((c: any) => [c.name, c]));

describe("esquema T-1.1", () => {
  it("montos son numeric(12,2)", () => {
    const checks: [any, string[]][] = [
      [s.productos, ["precio_base", "existencia", "existencia_minima"]],
      [s.cotizaciones, ["subtotal_neto", "iva", "total"]],
      [s.cotizacionItems, ["precio_unitario", "bruto_linea", "descuento_linea", "neto_linea"]],
    ];
    for (const [t, names] of checks) {
      const c = cols(t);
      for (const n of names) {
        expect(c[n].getSQLType()).toBe("numeric(12, 2)");
      }
    }
  });
  it("sku y folio únicos", () => {
    expect(cols(s.productos).sku.isUnique).toBe(true);
    expect(cols(s.cotizaciones).folio.isUnique).toBe(true);
    expect(cols(s.cotizaciones).token_publico.isUnique).toBe(true);
  });
  it("movimientos_inventario tiene origen con panel/integracion y motivo obligatorio", () => {
    const c = cols(s.movimientosInventario);
    expect(c.origen.enumValues).toEqual(["panel", "integracion"]);
    expect(c.motivo.notNull).toBe(true);
  });
  it("existen todas las tablas", () => {
    for (const t of [s.reglasPrecio, s.mensajes, s.configuracion, s.cotizacionItems]) {
      expect(getTableConfig(t).name).toBeTruthy();
    }
    expect(cols(s.cotizacionItems).sujeto_disponibilidad.notNull).toBe(true);
  });
  it("reglas_precio tiene activa y vigencia (RN-02.3)", () => {
    const c = cols(s.reglasPrecio);
    expect(c.activa.notNull).toBe(true);
    expect(c.vigente_desde.notNull).toBe(false);
    expect(c.vigente_hasta.notNull).toBe(false);
  });
});
