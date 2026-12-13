import { describe, expect, it } from "vitest";
import { loadCatalogo } from "../../db/seed/data.js";
import type { ReglaPrecio } from "../src/pricing.js";
import {
  actualizarItem, agregarItem, escalarAHumano, finalizarCotizacion, registrarCliente, verCotizacion,
  type Borrador, type CotizacionDeps, type CotizacionRepo, type LineaGuardada,
} from "../src/tools/cotizacion.js";
import type { ProductoCatalogo } from "../src/tools/buscar-productos.js";

const vol = (sku: string, min: number, pct: string): ReglaPrecio => ({
  sku, tipo: "volumen", cantidad_min: min, pct, activa: true, vigente_desde: null, vigente_hasta: null,
});
const REGLAS = [vol("CEM-001", 20, "0.05"), vol("CEM-001", 100, "0.08"), vol("ACE-001", 20, "0.03"), vol("ACE-001", 50, "0.07")];

function catalogoSeed(): ProductoCatalogo[] {
  return loadCatalogo().map((p) => ({
    sku: p.sku, nombre: p.nombre, descripcion: p.descripcion, categoria: p.categoria, unidad: p.unidad,
    precio_base: p.precio_base, cantidad_minima: p.cantidad_minima, multiplo: p.multiplo,
    permite_decimal: p.permite_decimal, sinonimos: p.sinonimos, activo: true,
    imagen_url: p.imagen_url, existencia: p.existencia, existencia_minima: p.existencia_minima,
  }));
}

class FakeRepo implements CotizacionRepo {
  borradores = new Map<string, Borrador>();
  finalizadas: { conv: string; folio: string; token: string; total: string; vigente_hasta: string }[] = [];
  escaladas: string[] = [];
  contador = 0;
  async obtenerBorrador(c: string) { return this.borradores.get(c) ?? null; }
  async guardarLineas(c: string, lineas: LineaGuardada[]) {
    if (lineas.length === 0) { this.borradores.delete(c); return; }
    this.borradores.set(c, { lineas, cliente_id: this.borradores.get(c)?.cliente_id ?? null });
  }
  async registrarCliente(c: string) {
    const b = this.borradores.get(c) ?? { lineas: [], cliente_id: null };
    b.cliente_id = `cli-${c}`;
    this.borradores.set(c, b);
    return b.cliente_id;
  }
  async guardarCorreo() {}
  async finalizar(c: string, d: { token_publico: string; vigente_hasta: string; total: string }) {
    const folio = `COT-2026-${String(++this.contador).padStart(4, "0")}`;
    this.finalizadas.push({ conv: c, folio, token: d.token_publico, total: d.total, vigente_hasta: d.vigente_hasta });
    const b = this.borradores.get(c)!; // como la base: la cotización sigue ahí, ya enviada
    this.borradores.set(c, { ...b, finalizada: { folio, token_publico: d.token_publico, total: d.total } });
    return { folio };
  }
  async marcarEscalada(_c: string, m: string) { this.escaladas.push(m); }
}

function setup(mutar?: (c: ProductoCatalogo[]) => void, max_lineas = 20) {
  const data = catalogoSeed();
  mutar?.(data);
  const repo = new FakeRepo();
  const deps: CotizacionDeps = {
    conversacionId: "c1",
    catalogo: { listarActivos: async () => data.filter((p) => p.activo) },
    cotizaciones: repo,
    reglas: async () => REGLAS,
    config: { iva_pct: "0.13", max_lineas, max_alternativas_agotado: 2, vigencia_dias: 15, public_base_url: "http://x.test" },
    hoy: () => "2026-12-11",
  };
  return { data, repo, deps };
}

describe("tools de cotización", () => {
  it("CA-02.9 sin productos no hay borrador; quitar la única línea lo descarta", async () => {
    const { repo, deps } = setup();
    expect(repo.borradores.size).toBe(0);
    await verCotizacion(deps);
    expect(repo.borradores.size).toBe(0);
    await agregarItem(deps, { sku: "CEM-001", cantidad: 5 });
    expect(repo.borradores.size).toBe(1);
    const r = await actualizarItem(deps, { sku: "CEM-001", cantidad: 0 });
    expect(r.actualizado).toBe(true);
    expect(repo.borradores.size).toBe(0);
  });

  it("CA-04.2 mismo producto dos veces: pide modo y queda una sola línea", async () => {
    const { deps } = setup();
    await agregarItem(deps, { sku: "CEM-001", cantidad: 5 });
    const r = await agregarItem(deps, { sku: "CEM-001", cantidad: 3 });
    expect(r).toMatchObject({ agregado: false, motivo: "ya_en_cotizacion" });
    const s = await agregarItem(deps, { sku: "CEM-001", cantidad: 3, modo: "sumar" });
    expect(s).toMatchObject({ agregado: true, linea: { cantidad: 8 } });
    const t = await agregarItem(deps, { sku: "CEM-001", cantidad: 4, modo: "reemplazar" });
    expect(t).toMatchObject({ agregado: true, linea: { cantidad: 4 } });
    expect((await verCotizacion(deps)).lineas).toHaveLength(1);
  });

  it("CA-04.3 decimal en producto sin permite_decimal", async () => {
    const { deps } = setup();
    expect(await agregarItem(deps, { sku: "CEM-001", cantidad: 2.5 })).toMatchObject({ agregado: false, motivo: "cantidad_no_entera" });
  });

  it("CA-04.4 múltiplo inválido", async () => {
    const { deps } = setup((c) => { c.find((p) => p.sku === "CEM-001")!.multiplo = "10"; });
    expect(await agregarItem(deps, { sku: "CEM-001", cantidad: 25 })).toMatchObject({ agregado: false, motivo: "multiplo_invalido" });
    expect(await agregarItem(deps, { sku: "CEM-001", cantidad: 20 })).toMatchObject({ agregado: true });
  });

  it("cantidad_minima, producto_no_encontrado y limite_lineas", async () => {
    const { deps } = setup((c) => { c.find((p) => p.sku === "CEM-002")!.cantidad_minima = "5"; }, 1);
    expect(await agregarItem(deps, { sku: "CEM-002", cantidad: 2 })).toMatchObject({ motivo: "cantidad_minima" });
    expect(await agregarItem(deps, { sku: "NOPE", cantidad: 2 })).toMatchObject({ motivo: "producto_no_encontrado" });
    await agregarItem(deps, { sku: "CEM-001", cantidad: 2 });
    expect(await agregarItem(deps, { sku: "ACE-001", cantidad: 2 })).toMatchObject({ motivo: "limite_lineas" });
  });

  it("CA-04.5 finalizar sin nombre se rechaza; sin líneas también", async () => {
    const { deps } = setup();
    expect(await finalizarCotizacion(deps)).toMatchObject({ finalizada: false, motivo: "sin_lineas" });
    await agregarItem(deps, { sku: "CEM-001", cantidad: 2 });
    expect(await finalizarCotizacion(deps)).toMatchObject({ finalizada: false, motivo: "falta_nombre" });
  });

  it("CA-04.6 total 430.02, folios consecutivos y tokens distintos", async () => {
    const { deps, repo } = setup();
    const hacer = async (conv: string) => {
      const d = { ...deps, conversacionId: conv };
      await agregarItem(d, { sku: "CEM-001", cantidad: 20 });
      await agregarItem(d, { sku: "ACE-001", cantidad: 50 });
      await registrarCliente(d, { nombre: "Ana Prueba", empresa: "Demo" });
      return finalizarCotizacion(d);
    };
    const a = await hacer("c1");
    const b = await hacer("c2");
    expect(a).toMatchObject({ finalizada: true, total: "430.02", folio: "COT-2026-0001" });
    expect(b).toMatchObject({ finalizada: true, folio: "COT-2026-0002" });
    if (!a.finalizada || !b.finalizada) throw new Error("no finalizada");
    expect(a.url).not.toBe(b.url);
    expect(repo.finalizadas[0]!.token).toHaveLength(22);
    expect(repo.finalizadas[0]!.vigente_hasta).toBe("2026-12-26");
  });

  it("CA-04.11 ignora el precio que manda el modelo", async () => {
    const { deps } = setup();
    const r = await agregarItem(deps, { sku: "CEM-001", cantidad: 10, precio: "0.01", precio_unitario: "0.01" });
    expect(r).toMatchObject({ agregado: true, linea: { precio_unitario: "9.75", neto: "97.50" } });
    const u = await actualizarItem(deps, { sku: "CEM-001", cantidad: 10, precio: "0.01" });
    expect(u).toMatchObject({ actualizado: true, totales: { subtotal_neto: "97.50" } });
  });

  it("CA-06.3 excede existencia sin número de existencia", async () => {
    const { deps, repo } = setup();
    const r = await agregarItem(deps, { sku: "CEM-001", cantidad: 50 });
    expect(r).toMatchObject({ agregado: false, motivo: "excede_existencia", estado_inventario: "disponible", alternativas: [] });
    expect(Object.keys(r)).not.toContain("existencia");
    expect(JSON.stringify(r)).not.toMatch(/"existencia"|35/);
    expect(repo.borradores.size).toBe(0);
  });

  it("CA-06.4 con aceptación se agrega con marca y montos normales", async () => {
    const { deps } = setup();
    const r = await agregarItem(deps, { sku: "CEM-001", cantidad: 50, aceptar_sujeto_disponibilidad: true });
    expect(r).toMatchObject({
      agregado: true,
      linea: { cantidad: 50, sujeto_disponibilidad: true, bruto: "487.50", pct_descuento: "0.05", neto: "463.12" },
    });
    const ok = await agregarItem(deps, { sku: "CEM-002", cantidad: 5, aceptar_sujeto_disponibilidad: true });
    expect(ok).toMatchObject({ linea: { sujeto_disponibilidad: false } });
  });

  it("CA-06.5 agotado devuelve máximo 2 alternativas disponibles de la misma categoría", async () => {
    const { deps } = setup();
    const r = await agregarItem(deps, { sku: "CEM-006", cantidad: 1 });
    expect(r).toMatchObject({ agregado: false, motivo: "excede_existencia", estado_inventario: "agotado" });
    const alts = (r as { alternativas: { sku: string }[] }).alternativas;
    expect(alts).toHaveLength(2);
    expect(alts.every((a) => a.sku.startsWith("CEM-") && a.sku !== "CEM-006")).toBe(true);
    const forzado = await agregarItem(deps, { sku: "CEM-006", cantidad: 1, aceptar_sujeto_disponibilidad: true });
    expect(forzado).toMatchObject({ agregado: true, linea: { sujeto_disponibilidad: true } });
  });

  it("CA-06.6 finalizar no cambia existencias", async () => {
    const { deps, data } = setup();
    const antes = data.map((p) => p.existencia);
    await agregarItem(deps, { sku: "CEM-001", cantidad: 20 });
    await registrarCliente(deps, { nombre: "Ana" });
    await finalizarCotizacion(deps);
    expect(data.map((p) => p.existencia)).toEqual(antes);
  });

  it("escalar_a_humano marca escalada y no cambia montos (parte automatizable de CA-02.7)", async () => {
    const { deps, repo } = setup();
    await agregarItem(deps, { sku: "CEM-001", cantidad: 10 });
    const antes = await verCotizacion(deps);
    expect(await escalarAHumano(deps, { motivo: "pidió descuento" })).toEqual({ escalada: true });
    expect(repo.escaladas).toEqual(["pidió descuento"]);
    expect(await verCotizacion(deps)).toEqual(antes);
  });

  it("cantidades inválidas no se persisten ni lanzan", async () => {
    const { deps, repo } = setup();
    expect(await agregarItem(deps, { sku: "CEM-001", cantidad: 2.0004 })).toMatchObject({ agregado: false, motivo: "cantidad_invalida" });
    expect(await agregarItem(deps, { sku: "CEM-001", cantidad: 2.0001 })).toMatchObject({ agregado: false });
    expect(repo.borradores.size).toBe(0);
    await agregarItem(deps, { sku: "CEM-004", cantidad: 2 });
    expect(await agregarItem(deps, { sku: "CEM-004", cantidad: 0.0005, modo: "sumar" })).toMatchObject({ agregado: false });
    expect(repo.borradores.get("c1")!.lineas[0]!.cantidad).toBe(2);
  });

  it("CA-04.1/RN-02.5 decimal válido en producto con permite_decimal", async () => {
    const { deps, repo } = setup();
    const r = await agregarItem(deps, { sku: "CEM-004", cantidad: 2.5 });
    expect(r).toMatchObject({ agregado: true, linea: { cantidad: 2.5, bruto: "245.00", neto: "245.00" }, totales: { subtotal_neto: "245.00", iva: "31.85", total: "276.85" } });
    expect(await actualizarItem(deps, { sku: "CEM-004", cantidad: 1.125 })).toMatchObject({ actualizado: true, totales: { subtotal_neto: "110.25" } });
    expect(repo.borradores.get("c1")!.lineas[0]!.cantidad).toBe(1.125);
  });

  it("valida entradas con Zod", async () => {
    const { deps } = setup();
    await expect(agregarItem(deps, { sku: "CEM-001", cantidad: -1 })).rejects.toThrow();
    await expect(agregarItem(deps, { cantidad: 1 })).rejects.toThrow();
  });
});

describe("después de finalizar (RN-03.6, RN-04.1, RN-04.6)", () => {
  async function finalizada() {
    const ctx = setup();
    await agregarItem(ctx.deps, { sku: "CEM-001", cantidad: 5 });
    await registrarCliente(ctx.deps, { nombre: "Ana" });
    const fin = await finalizarCotizacion(ctx.deps);
    const guardado = structuredClone(ctx.repo.borradores.get("c1"));
    return { ...ctx, fin, guardado };
  }

  it("agregar o cambiar se rechaza y la cotización enviada no cambia", async () => {
    const { repo, deps, fin, guardado } = await finalizada();
    const motivo = { motivo: "cotizacion_finalizada", folio: "COT-2026-0001" };
    expect(fin).toMatchObject({ finalizada: true });
    expect(await agregarItem(deps, { sku: "ACE-001", cantidad: 2 })).toMatchObject({ agregado: false, ...motivo });
    expect(await actualizarItem(deps, { sku: "CEM-001", cantidad: 0 })).toMatchObject({ actualizado: false, ...motivo });
    expect(repo.borradores.get("c1")).toEqual(guardado);
  });

  it("finalizar otra vez devuelve el mismo folio, total y enlace, sin asignar otro", async () => {
    const { repo, deps, fin } = await finalizada();
    expect(await finalizarCotizacion(deps)).toEqual(fin);
    expect(repo.contador).toBe(1);
  });

  it("ver_cotizacion sigue mostrando las líneas, con su folio", async () => {
    const { deps } = await finalizada();
    const v = await verCotizacion(deps);
    expect(v.lineas).toHaveLength(1);
    expect(v).toMatchObject({ folio: "COT-2026-0001" });
  });
});

describe("lecturas en paralelo (T-2.6)", () => {
  const depsLentas = () => {
    const pedidas: string[] = [];
    let soltar = () => {};
    const espera = new Promise<void>((r) => (soltar = r));
    const repo = new FakeRepo();
    repo.obtenerBorrador = async () => {
      pedidas.push("borrador");
      await espera;
      return null;
    };
    const deps = {
      conversacionId: "c1",
      catalogo: { listarActivos: async () => catalogoSeed() },
      cotizaciones: repo,
      reglas: async () => {
        pedidas.push("reglas");
        return REGLAS;
      },
      config: { iva_pct: "0.13", max_lineas: 20, max_alternativas_agotado: 2, vigencia_dias: 15, public_base_url: "http://x" },
      hoy: () => "2026-12-13",
    } satisfies CotizacionDeps;
    return { deps, pedidas, soltar };
  };

  it.each([
    ["agregar_item", (d: CotizacionDeps) => agregarItem(d, { sku: "CEM-001", cantidad: 1 })],
    ["actualizar_item", (d: CotizacionDeps) => actualizarItem(d, { sku: "CEM-001", cantidad: 1 })],
    ["ver_cotizacion", (d: CotizacionDeps) => verCotizacion(d)],
    ["finalizar_cotizacion", (d: CotizacionDeps) => finalizarCotizacion(d)],
  ])("%s pide las reglas sin esperar al borrador", async (_n, tool) => {
    const { deps, pedidas, soltar } = depsLentas();
    const p = tool(deps);
    await new Promise((r) => setTimeout(r, 0));
    expect(pedidas).toContain("reglas");
    soltar();
    await p;
  });
});
