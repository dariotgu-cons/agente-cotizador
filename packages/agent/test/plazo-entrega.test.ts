import { describe, expect, it } from "vitest";
import { agregarItem, type Borrador, type CotizacionDeps, type CotizacionRepo, type LineaGuardada } from "../src/tools/cotizacion.js";
import type { ProductoCatalogo } from "../src/tools/buscar-productos.js";

const producto = (extra: Partial<ProductoCatalogo> = {}): ProductoCatalogo => ({
  sku: "ESC-001", nombre: "Escáner de prueba", descripcion: null, categoria: "escaneres", unidad: "pieza",
  precio_base: "1000.00", cantidad_minima: "1", multiplo: "1", permite_decimal: false, sinonimos: [], activo: true,
  imagen_url: null, existencia: "0", existencia_minima: "2", plazo_entrega_dias: 10, ...extra,
});

function setup(p: ProductoCatalogo, plazoEntrega: boolean) {
  const borradores = new Map<string, Borrador>();
  const repo: CotizacionRepo = {
    obtenerBorrador: async (c) => borradores.get(c) ?? null,
    guardarLineas: async (c: string, lineas: LineaGuardada[]) => { borradores.set(c, { lineas, cliente_id: null }); },
    registrarCliente: async () => "cli", guardarCorreo: async () => {},
    finalizar: async () => ({ folio: "COT-2026-0001" }), marcarEscalada: async () => {},
  };
  const deps: CotizacionDeps = {
    conversacionId: "c1",
    catalogo: { listarActivos: async () => [p] },
    cotizaciones: repo,
    reglas: async () => [],
    config: { iva_pct: "0.16", max_lineas: 20, max_alternativas_agotado: 2, vigencia_dias: 15, public_base_url: "http://x.test" },
    hoy: () => "2026-12-11",
    plazoEntrega,
  };
  return { deps, borradores };
}

describe("plazo de entrega (RN-08.22)", () => {
  it("CA-08.12 agotado con plazo 10: agregar_item lo devuelve y la línea queda sujeta a disponibilidad", async () => {
    const { deps } = setup(producto(), true);
    const r1 = await agregarItem(deps, { sku: "ESC-001", cantidad: 1 });
    expect(r1).toMatchObject({ agregado: false, motivo: "excede_existencia", plazo_entrega_dias: 10 });
    const r2 = await agregarItem(deps, { sku: "ESC-001", cantidad: 1, aceptar_sujeto_disponibilidad: true });
    expect(r2).toMatchObject({ agregado: true, plazo_entrega_dias: 10, linea: { sujeto_disponibilidad: true } });
    expect(JSON.stringify(r2)).not.toContain("existencia\"");
  });

  it("cantidad que excede la existencia también devuelve el plazo", async () => {
    const { deps } = setup(producto({ existencia: "3" }), true);
    expect(await agregarItem(deps, { sku: "ESC-001", cantidad: 5 })).toMatchObject({ plazo_entrega_dias: 10 });
  });

  it("con stock suficiente no hay plazo; sin módulo o sin dato tampoco", async () => {
    expect(await agregarItem(setup(producto({ existencia: "9" }), true).deps, { sku: "ESC-001", cantidad: 1 })).not.toHaveProperty("plazo_entrega_dias");
    expect(await agregarItem(setup(producto(), false).deps, { sku: "ESC-001", cantidad: 1 })).not.toHaveProperty("plazo_entrega_dias");
    expect(await agregarItem(setup(producto({ plazo_entrega_dias: null }), true).deps, { sku: "ESC-001", cantidad: 1 })).not.toHaveProperty("plazo_entrega_dias");
  });
});
