// T-7.3: paquete `compucenter-mx` (DEC-58) a partir de docs/datos/compucenter-catalogo-base.csv.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";
import { cargarVertical, validarPaquete, VERTICALES_DIR } from "@paula/vertical";
import { buscarProductos, type ProductoCatalogo } from "../../agent/src/tools/buscar-productos.js";
import { configDePaquete, productosDePaquete } from "../seed/data.js";
import { sembrar } from "../seed/sembrar.js";

const { errores, paquete } = validarPaquete("compucenter-mx");
const catalogo = paquete ? productosDePaquete(paquete) : [];
const base = readFileSync(join(VERTICALES_DIR, "..", "docs", "datos", "compucenter-catalogo-base.csv"), "utf8")
  .trim().split(/\r?\n/).slice(1).map((l) => l.split(","));
const archivo = (n: string) => readFileSync(join(VERTICALES_DIR, "compucenter-mx", n), "utf8");

describe("T-7.3 compucenter-mx", () => {
  it("valida: MXN, IVA 16 %, America/Mexico_City", () => {
    expect(errores).toEqual([]);
    expect(paquete!.config.region).toMatchObject({
      pais: "MX", moneda: "MXN", zona_horaria: "America/Mexico_City", impuesto: { nombre: "IVA", pct: "0.16" },
    });
    expect(configDePaquete(paquete!).sesiones_por_ip_hora).toBe("60");
  });

  it("los 12 modelos del catálogo base, con ficha completa y marcados como prueba", () => {
    expect(catalogo.map((p) => p.sku).sort()).toEqual(base.map((f) => f[0]!).sort());
    for (const p of catalogo) {
      expect(p.descripcion, p.sku).toMatch(/de prueba/);
      expect(p.atributos, p.sku).toMatchObject({
        tipo: expect.any(String), paginas_por_minuto: expect.any(Number),
        ciclo_diario: expect.any(Number), conectividad: expect.any(String),
      });
      expect(p.codigos).toContain(p.sku);
      expect(p.plazo_entrega_dias, p.sku).toEqual(expect.any(Number));
    }
  });

  it("la marca solo aparece en los modelos confirmados (SPEC-09)", () => {
    const confirmados = base.filter((f) => f[3] === "true").map((f) => f[0]!);
    expect(catalogo.filter((p) => p.atributos?.marca).map((p) => p.sku)).toEqual(confirmados);
    for (const p of catalogo.filter((p) => !confirmados.includes(p.sku))) {
      expect(JSON.stringify(p)).not.toMatch(/avision/i);
    }
    for (const n of ["dominio.md", "guion-ensayo.md", "vertical.json"]) expect(archivo(n)).not.toMatch(/avision/i);
  });

  it("el guion tiene al menos 8 conversaciones y trata de tú (CA-08.6)", () => {
    const guion = archivo("guion-ensayo.md");
    expect(guion.match(/^## Conversación/gm)!.length).toBeGreaterThanOrEqual(8);
    const agente = guion.split(/\r?\n/).filter((l) => l.startsWith("Paula:")).join("\n");
    expect(agente).not.toMatch(/\b(usted|ustedes|vos|chido|órale|qué onda|va que va)\b/i);
  });

  it("la búsqueda encuentra por código dictado y por tipo, sin existencia", async () => {
    const productos: ProductoCatalogo[] = catalogo.map((p) => ({ ...p, activo: true }));
    const deps = {
      productos: { listarActivos: async () => productos }, maxResultados: 12,
      atributos: paquete!.config.catalogo.atributos, codigosAlternos: true,
    };
    const porCodigo = await buscarProductos(deps, { consulta: "ad 370" });
    expect(porCodigo.resultados[0]).toMatchObject({ sku: "AD370", coincidio_codigo: "AD370" });
    const portatiles = await buscarProductos(deps, { consulta: "escáner portátil" });
    expect(portatiles.resultados.map((r) => r.sku).sort()).toEqual(["AD215", "AD215L"]);
    const todos = await buscarProductos(deps, { consulta: "escáner" });
    expect(todos.resultados).toHaveLength(12);
    expect(JSON.stringify(todos)).not.toContain("existencia");
  });

  it("el seed guarda atributos, códigos y plazo de entrega", async () => {
    const inserts: { sql: string; params: unknown[] }[] = [];
    const db = drizzle(async (sql, params) => {
      if (/^insert into "productos"/.test(sql)) inserts.push({ sql, params });
      return { rows: [] };
    });
    await sembrar(db, paquete!);
    expect(inserts).toHaveLength(12);
    const ad370 = inserts.find((q) => q.params.includes("AD370"))!;
    expect(ad370.sql).toMatch(/"atributos".*"codigos".*"plazo_entrega_dias"/);
    expect(ad370.params.some((v) => typeof v === "string" && v.includes('"ciclo_diario":12000'))).toBe(true);
  });

  it("un paquete sin atributos ni módulos no toca esas columnas (CA-08.3)", () => {
    for (const p of productosDePaquete(cargarVertical("construccion"))) {
      expect(p).not.toHaveProperty("atributos");
      expect(p).not.toHaveProperty("codigos");
      expect(p).not.toHaveProperty("plazo_entrega_dias");
    }
  });
});
