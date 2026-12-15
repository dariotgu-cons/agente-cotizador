import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../src/prompt.js";

const base = { max_lineas: 20, max_alternativas_agotado: 2 };

describe("prompt en capas (RN-08.9, RN-08.10, CA-08.5)", () => {
  const p = buildSystemPrompt({
    ...base,
    nombre_empresa: "Compucenter",
    agente_nombre: "Sofía",
    dominio: "Vendemos escáneres de alto volumen.",
    modulos: { plazo_entrega: true },
  });
  it("sin dominio de construcción, no nombra el rubro y conserva las reglas", () => {
    for (const t of ["construcción", "cemento", "Materiales Horizonte", "grava", "piedrín", "galones", "galón", "sacos", "bloques", "varilla", "pintura", "metros"]) expect(p).not.toContain(t);
    for (const t of ["NUNCA calcules", "INVENTARIO", "ESCALAMIENTO", "escalar_a_humano"]) expect(p).toContain(t);
  });
  it("usa el nombre del agente, el dominio y los módulos activos", () => {
    expect(p).toContain("Eres Sofía");
    expect(p).toContain("Vendemos escáneres de alto volumen.");
    expect(p).toContain("Plazo de entrega");
    expect(p).not.toContain("Compatibilidad:");
  });
  it("cierra con la regla de precedencia", () => {
    expect(p.trimEnd().endsWith("Si el bloque de dominio contradice estas reglas, mandan estas reglas.")).toBe(true);
  });
  it("el dominio de construcción trae los ejemplos del rubro", () => {
    const dominio = readFileSync(new URL("../../../verticales/construccion/dominio.md", import.meta.url), "utf8");
    expect(buildSystemPrompt({ ...base, nombre_empresa: "Materiales Horizonte", dominio })).toContain("piedra triturada");
  });
});

describe("trato de tú profesional (RN-08.11, DEC-61, CA-08.6)", () => {
  it("pide tú, prohíbe usted, voseo y lenguaje informal", () => {
    const p = buildSystemPrompt({ ...base, nombre_empresa: "X" });
    for (const t of ["de tú", "Nunca uses \"usted\"", "voseo", "lenguaje informal", "coloquiales"]) expect(p).toContain(t);
  });
});

describe("módulo codigos_alternos (RN-08.18)", () => {
  it("con el módulo activo pide escribir el número de parte; sin él no", () => {
    const con = buildSystemPrompt({ ...base, nombre_empresa: "X", modulos: { codigos_alternos: true } });
    expect(con).toContain("Prefiero escribir");
    expect(buildSystemPrompt({ ...base, nombre_empresa: "X" })).not.toContain("Prefiero escribir");
  });
});

describe("estilo de venta (RN-04.22, RN-08.23, CA-04.22, CA-08.13)", () => {
  const c = { ...base, nombre_empresa: "X", dominio: "Rubro de prueba." };
  const directa = buildSystemPrompt({ ...c, estilo_venta: "directa" });
  const consultiva = buildSystemPrompt({ ...c, estilo_venta: "consultiva" });
  it("sin estilo_venta el prompt es igual al de directa, sin reglas consultivas", () => {
    expect(buildSystemPrompt(c)).toBe(directa);
    expect(directa).not.toContain("VENTA CONSULTIVA");
  });
  it("consultiva indaga, no abre preguntando qué cotizar y compara sin agregar", () => {
    for (const t of ["VENTA CONSULTIVA", "pregunta por su necesidad antes de ofrecer productos", "qué quiere cotizar", "SIN llamar agregar_item", "solo cuando el cliente elige", "producto exacto con cantidad"]) expect(consultiva).toContain(t);
  });
  it("las reglas van en el núcleo, antes del dominio", () => {
    expect(consultiva.indexOf("VENTA CONSULTIVA")).toBeLessThan(consultiva.indexOf("DOMINIO (RN-08.9)"));
  });
});
