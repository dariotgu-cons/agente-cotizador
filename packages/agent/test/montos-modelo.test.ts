// CA-04.9, DEC-04: lo que el modelo recibe no puede confundir el monto de un producto con el de la cotización.
// Reproduce una sesión real: 45 ladrillos y 15 sacos de cemento; Paula dictó 21.36 y 186.62 como montos por producto.
import { describe, expect, it } from "vitest";
import { loadCatalogo } from "../../db/seed/data.js";
import { buildSystemPrompt } from "../src/prompt.js";
import { ejecutarTool, type ToolDeps } from "../src/text-agent.js";
import type { Borrador, CotizacionRepo, LineaGuardada } from "../src/tools/cotizacion.js";
import { verCotizacion } from "../src/tools/cotizacion.js";

function setup(): ToolDeps {
  const catalogo = loadCatalogo().map((p) => ({ ...p, activo: true }));
  let borrador: Borrador | null = null;
  const cotizaciones: CotizacionRepo = {
    obtenerBorrador: async () => borrador,
    guardarLineas: async (_c: string, lineas: LineaGuardada[]) => {
      borrador = lineas.length ? { lineas, cliente_id: borrador?.cliente_id ?? null } : null;
    },
    registrarCliente: async () => {
      borrador!.cliente_id = "cli";
      return "cli";
    },
    guardarCorreo: async () => {},
    finalizar: async (_c, d) => {
      borrador!.finalizada = { folio: "COT-2026-0001", token_publico: d.token_publico, total: d.total };
      return { folio: "COT-2026-0001" };
    },
    marcarEscalada: async () => {},
  };
  const repo = { listarActivos: async () => catalogo };
  return {
    conversacionId: "c1",
    catalogo: repo,
    productos: repo,
    cotizaciones,
    reglas: async () => [],
    config: { iva_pct: "0.13", max_lineas: 20, max_alternativas_agotado: 2, vigencia_dias: 15, public_base_url: "http://x.test" },
    hoy: () => "2026-12-13",
    maxResultados: 5,
  };
}

const ladrillos = { sku: "BLO-006", cantidad: 45 };
const cemento = { sku: "CEM-001", cantidad: 15 };
/** Nombres que no dicen de qué es el monto. */
const AMBIGUOS = /"(total|totales|neto|bruto|subtotal_neto)":/;

describe("montos que recibe el modelo (CA-04.9, DEC-04)", () => {
  it("agregar_item separa el total de la línea del total de la cotización", async () => {
    const deps = setup();
    const a = await ejecutarTool(deps, "agregar_item", ladrillos);
    const b = await ejecutarTool(deps, "agregar_item", cemento);
    expect(a).toMatchObject({ agregado: true, linea: { total_linea: "18.90" }, total_cotizacion_con_iva: "21.36" });
    expect(b).toMatchObject({ agregado: true, linea: { total_linea: "146.25" }, total_cotizacion_con_iva: "186.62" });
    expect(JSON.stringify([a, b])).not.toMatch(AMBIGUOS);
  });

  it("ver_cotizacion da un total_linea por producto, igual al de la pantalla", async () => {
    const deps = setup();
    await ejecutarTool(deps, "agregar_item", ladrillos);
    await ejecutarTool(deps, "agregar_item", cemento);
    const v = await ejecutarTool(deps, "ver_cotizacion", {});
    expect(v).toMatchObject({
      lineas: [{ total_linea: "18.90" }, { total_linea: "146.25" }],
      subtotal_sin_iva: "165.15",
      iva: "21.47",
      total_cotizacion_con_iva: "186.62",
    });
    expect(JSON.stringify(v)).not.toMatch(AMBIGUOS);
    // La pantalla conserva su forma y los mismos montos (RN-04.10, RN-04.11).
    expect(await verCotizacion(deps)).toMatchObject({
      lineas: [{ neto: "18.90" }, { neto: "146.25" }],
      totales: { subtotal_neto: "165.15", iva: "21.47", total: "186.62" },
    });
  });

  it("actualizar_item (aceptado o rechazado) y finalizar_cotizacion nombran el total igual", async () => {
    const deps = setup();
    await ejecutarTool(deps, "agregar_item", cemento);
    const u = await ejecutarTool(deps, "actualizar_item", { sku: "CEM-001", cantidad: 10 });
    const r = await ejecutarTool(deps, "actualizar_item", { sku: "NOPE", cantidad: 1 });
    await ejecutarTool(deps, "registrar_cliente", { nombre: "Ana" });
    const f = await ejecutarTool(deps, "finalizar_cotizacion", {});
    expect(u).toMatchObject({ actualizado: true, total_cotizacion_con_iva: "110.18" });
    expect(r).toMatchObject({ actualizado: false, motivo: "producto_no_encontrado", total_cotizacion_con_iva: "110.18" });
    expect(f).toMatchObject({ finalizada: true, folio: "COT-2026-0001", total_cotizacion_con_iva: "110.18" });
    expect(JSON.stringify([u, r, f])).not.toMatch(AMBIGUOS);
  });

  it("el prompt dice qué campo leer y prohíbe sumar o usar el total como monto de un producto", () => {
    const prompt = buildSystemPrompt({ nombre_empresa: "Materiales Horizonte", max_lineas: 20, max_alternativas_agotado: 2 });
    for (const t of ["total_linea", "total_cotizacion_con_iva", "Nunca sumes", "Nunca lo digas como monto de un producto"]) {
      expect(prompt).toContain(t);
    }
  });
});
