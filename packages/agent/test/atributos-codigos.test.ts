import { describe, expect, it } from "vitest";
import { buscarProductos, type AtributoDef, type ProductoCatalogo } from "../src/tools/buscar-productos.js";

const base = {
  descripcion: null, categoria: "Rodamientos", unidad: "unidad", precio_base: "10.00", cantidad_minima: "1",
  multiplo: "1", permite_decimal: false, sinonimos: [], activo: true, imagen_url: null,
  existencia: "7.00", existencia_minima: "2", atributos: {}, codigos: [],
} satisfies Omit<ProductoCatalogo, "sku" | "nombre">;

const defs: AtributoDef[] = [
  { clave: "marca", etiqueta: "Marca", tipo: "texto", buscable: true, para_modelo: true },
  { clave: "lote_interno", etiqueta: "Lote", tipo: "texto", buscable: false, para_modelo: false },
];
const data: ProductoCatalogo[] = [
  { ...base, sku: "ROD-001", nombre: "Taladro percutor", atributos: { marca: "Bosch", lote_interno: "L-9" } },
  { ...base, sku: "ROD-002", nombre: "Rodamiento 6203 2RS", codigos: ["SKF-6203-2RS", "OEM 6203.2RS"] },
  { ...base, sku: "ROD-003", nombre: "Rodamiento genérico 6203", sinonimos: ["rodamiento 6203 2rs generico"] },
];
const buscar = (consulta: string, atributos: AtributoDef[] = defs, codigos = true) =>
  buscarProductos({ productos: { listarActivos: async () => data }, maxResultados: 5, atributos, codigosAlternos: codigos }, { consulta });

describe("atributos y códigos (RN-08.14 a RN-08.17)", () => {
  it("CA-08.9 busca por atributo buscable y devuelve solo los para_modelo, sin existencia", async () => {
    const r = (await buscar("bosch")).resultados;
    expect(r[0]!.sku).toBe("ROD-001");
    expect(r[0]!.atributos).toEqual({ marca: "Bosch" });
    expect(JSON.stringify(r)).not.toContain("existencia\"");
    expect(JSON.stringify(r)).not.toContain("L-9");
  });
  it("un atributo no buscable no se compara", async () => {
    expect((await buscar("L-9")).resultados).toEqual([]);
  });
  it("CA-08.10 código normalizado va primero con coincidio_codigo", async () => {
    const r = (await buscar("skf 6203 2rs")).resultados;
    expect(r[0]!.sku).toBe("ROD-002");
    expect(r[0]!.coincidio_codigo).toBe("SKF-6203-2RS");
    expect(r[1]?.coincidio_codigo).toBeUndefined();
  });
  it("RN-08.17 ignora puntos, guiones y espacios", async () => {
    expect((await buscar("oem6203.2rs")).resultados[0]!.coincidio_codigo).toBe("OEM 6203.2RS");
  });
  it("sin el módulo no se buscan códigos", async () => {
    expect((await buscar("skf 6203 2rs", defs, false)).resultados.some((x) => x.coincidio_codigo)).toBe(false);
  });
  it("sin atributos declarados la salida no trae el campo", async () => {
    expect((await buscar("rodamiento", [], false)).resultados[0]).not.toHaveProperty("atributos");
  });
});
