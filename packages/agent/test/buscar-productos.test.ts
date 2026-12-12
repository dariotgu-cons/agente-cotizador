import { describe, expect, it } from "vitest";
import { loadCatalogo } from "../../db/seed/data.js";
import { buscarProductos, estadoInventario, type ProductoCatalogo } from "../src/tools/buscar-productos.js";

function catalogo(): ProductoCatalogo[] {
  return loadCatalogo().map((p) => ({
    sku: p.sku, nombre: p.nombre, descripcion: p.descripcion, categoria: p.categoria, unidad: p.unidad,
    precio_base: p.precio_base, cantidad_minima: p.cantidad_minima, multiplo: p.multiplo,
    permite_decimal: p.permite_decimal, sinonimos: p.sinonimos, activo: true,
    imagen_url: p.imagen_url, existencia: p.existencia, existencia_minima: p.existencia_minima,
  }));
}
function setup(mutar?: (c: ProductoCatalogo[]) => void, max = 5) {
  const data = catalogo();
  mutar?.(data);
  const deps = { productos: { listarActivos: async () => data.filter((p) => p.activo) }, maxResultados: max };
  return { data, buscar: (consulta: string, categoria?: string) => buscarProductos(deps, { consulta, categoria }) };
}

describe("buscar_productos", () => {
  it("CA-01.1 cemento -> CEM-001 primero", async () => {
    expect((await setup().buscar("cemento")).resultados[0]!.sku).toBe("CEM-001");
  });
  it("CA-01.2 sinónimo block", async () => {
    expect((await setup().buscar("block")).resultados.map((r) => r.sku)).toContain("BLO-001");
  });
  it("CA-01.3 mayúsculas y acentos", async () => {
    const s = setup();
    const a = await s.buscar("CEMENTO"), b = await s.buscar("cemento"), c = await s.buscar("cémento");
    expect(a).toEqual(b);
    expect(c).toEqual(b);
  });
  it("CA-01.4 inactivo no aparece (RN-01.2)", async () => {
    const s = setup((d) => { d.find((p) => p.sku === "CEM-002")!.activo = false; });
    const r = await s.buscar("Cemento blanco 25 kg");
    expect(r.resultados.map((x) => x.sku)).not.toContain("CEM-002");
  });
  it("CA-01.5 sin coincidencias -> categorías", async () => {
    const r = await setup().buscar("xyzzy");
    expect(r.resultados).toEqual([]);
    expect(r.categorias_disponibles).toHaveLength(5);
  });
  it("CA-01.6 máximo 5", async () => {
    const r = await setup().buscar("de");
    expect(r.resultados).toHaveLength(5);
  });
  it("CA-01.7 precio nuevo visible", async () => {
    const s = setup();
    expect((await s.buscar("cemento")).resultados[0]!.precio_unitario).toBe("9.75");
    s.data.find((p) => p.sku === "CEM-001")!.precio_base = "10.50";
    expect((await s.buscar("cemento")).resultados[0]!.precio_unitario).toBe("10.50");
  });
  it("CA-06.1 agotado", async () => {
    const s = setup((d) => { d.find((p) => p.sku === "CEM-001")!.existencia = "0"; });
    expect((await s.buscar("cemento")).resultados[0]!.estado_inventario).toBe("agotado");
  });
  it("CA-06.2 bajo / disponible", () => {
    expect(estadoInventario("8", "10")).toBe("bajo");
    expect(estadoInventario("10", "10")).toBe("bajo");
    expect(estadoInventario("11", "10")).toBe("disponible");
    expect(estadoInventario("0", "10")).toBe("agotado");
  });
  it("RN-06.12 la salida nunca incluye existencia", async () => {
    const txt = JSON.stringify(await setup().buscar("cemento"));
    expect(txt).not.toContain("existencia");
  });
  it("filtra por categoría y valida entrada con Zod", async () => {
    const s = setup();
    expect((await s.buscar("cemento", "Pinturas")).resultados).toEqual([]);
    await expect(s.buscar("")).rejects.toThrow();
  });
});
