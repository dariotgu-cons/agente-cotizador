/// <reference types="node" />
// Imagen genérica por categoría (RN-01.12; CA-01.9) y la imagen no llega al modelo.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadCatalogo } from "../../db/seed/data.js";
import { imagenProducto } from "../src/imagen-producto.js";
import { buscarProductos } from "../src/tools/buscar-productos.js";
import { sinImagenes } from "../src/vista-modelo.js";

const publico = (url: string) => fileURLToPath(new URL(`../../../apps/web/public${url}`, import.meta.url));

describe("CA-01.9 producto sin imagen", () => {
  it("usa la imagen genérica de su categoría, que existe en la web", () => {
    for (const p of loadCatalogo()) {
      const url = imagenProducto(null, p.categoria)!;
      expect(url).toMatch(/^\/img\/categorias\/[a-z]+\.svg$/);
      expect(existsSync(publico(url)), url).toBe(true);
      expect(existsSync(publico(p.imagen_url)), p.imagen_url).toBe(true);
    }
  });

  it("respeta la imagen propia; sin categoría conocida queda null (marcador)", () => {
    expect(imagenProducto("https://x/CEM-001.webp", "Pinturas")).toBe("https://x/CEM-001.webp");
    expect(imagenProducto(null, "Otra")).toBeNull();
  });

  it("buscar_productos manda la genérica al navegador", async () => {
    const p = loadCatalogo()[0]!;
    const r = await buscarProductos(
      { productos: { listarActivos: async () => [{ ...p, activo: true, imagen_url: null }] }, maxResultados: 5 },
      { consulta: "cemento" },
    );
    expect(r.resultados[0]!.imagen_url).toBe("/img/categorias/cemento.svg");
  });
});

describe("RN-01.12 la imagen no se envía al modelo", () => {
  it("quita imagen_url de los resultados sin alterar el original", () => {
    const salida = { resultados: [{ sku: "A", imagen_url: "/a.svg" }], categorias_disponibles: [] };
    expect(sinImagenes(salida)).toEqual({ resultados: [{ sku: "A" }], categorias_disponibles: [] });
    expect(salida.resultados[0]!.imagen_url).toBe("/a.svg");
    expect(sinImagenes({ error: "x" })).toEqual({ error: "x" });
    expect(sinImagenes(null)).toBeNull();
  });
});
