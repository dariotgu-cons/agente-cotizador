import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../src/prompt.js";
import { ejecutarTool, functionDeclarations } from "../src/text-agent.js";

const prompt = buildSystemPrompt({ nombre_empresa: "Materiales Horizonte", max_lineas: 20, max_alternativas_agotado: 2 });

describe("prompt de Paula", () => {
  it("incluye las reglas de estilo, precios, inventario y escalamiento", () => {
    for (const t of ["Materiales Horizonte", "Trata al cliente de tú", "2 frases", "NUNCA calcules", "descuento", "escalar_a_humano", "sujeta a confirmación", "quedan pocas unidades", "hasta 3 opciones"]) {
      expect(prompt).toContain(t);
    }
  });
});

describe("alias regionales (RN-01.6)", () => {
  it("el prompt manda usar el término del cliente, aclarar el oficial y no inventar equivalencias", () => {
    for (const t of ["coincidio_sinonimo", "término del cliente", "nombre oficial", "No inventes equivalencias"]) {
      expect(prompt).toContain(t);
    }
  });
});

describe("tools del agente de texto", () => {
  it("declara las 8 tools", () => {
    expect(functionDeclarations()).toHaveLength(8);
  });
  it("agregar_item no expone precio al modelo (regla dura 1)", () => {
    const d = functionDeclarations().find((x) => x.name === "agregar_item")!;
    expect(JSON.stringify(d.parametersJsonSchema)).not.toContain("precio");
  });
  it("entrada inválida vuelve como error controlado", async () => {
    const r = await ejecutarTool({} as never, "buscar_productos", { consulta: "" });
    expect(r).toMatchObject({ error: "entrada_invalida" });
  });
});
