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

describe("correo por voz (RN-03.15, RN-03.16, DEC-64)", () => {
  it("manda pasar el dictado a pedir_correo y abrir el campo si no se entendió", () => {
    expect(prompt).not.toContain("El correo no se dicta");
    for (const t of ["pedir_correo con el parámetro correo", "arroba", "pedir_correo sin el parámetro correo", '"Quiero hablar con una asesora"']) {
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

describe("confirmación antes de finalizar (RN-04.18, RN-04.18a, CA-04.14)", () => {
  it("manda leer líneas y total con IVA, preguntar y esperar el sí", () => {
    for (const t of ["ver_cotizacion", "¿la confirmamos?", "IVA incluido", "Confirmar cotización"]) {
      expect(prompt).toContain(t);
    }
  });
  it("con 'no' o 'cambiar' no llama finalizar_cotizacion", () => {
    expect(prompt).toContain('Si dice "no" o "cambiar", NO llames finalizar_cotizacion');
  });
});

describe("menos repetición (RN-04.2, RN-04.17, CA-04.13, CA-04.18, DEC-44)", () => {
  it("agrega el producto definido sin pedir confirmación", () => {
    expect(prompt).toContain("llama agregar_item de inmediato, sin pedir confirmación");
    expect(prompt).not.toContain("¿correcto?");
    expect(prompt).not.toContain("pasa directo a confirmar");
  });
  it("reconoce el cambio en una frase y no repite la lista", () => {
    expect(prompt).toContain("UNA sola frase");
    expect(prompt).toContain("el total con IVA incluido queda en");
    expect(prompt).toContain("No repitas la lista");
    expect(prompt).toContain("solo en la confirmación final");
  });
});

describe("sin montos por producto ni repeticiones (RN-04.2, RN-04.7, RN-04.17, RN-04.18, DEC-46)", () => {
  it("no dicta montos por producto salvo que el cliente los pida (CA-04.19)", () => {
    expect(prompt).toContain("NO digas precios unitarios ni montos por producto, salvo que el cliente los pida");
    expect(prompt).not.toContain("total de línea");
  });
  it("revisión final única con todas las líneas y el total (CA-04.14)", () => {
    expect(prompt).toContain("TODAS las líneas, solo producto y cantidad");
    expect(prompt).toContain("una sola vez");
    expect(prompt).not.toContain("las 3 primeras");
  });
  it("tras un cambio en la revisión dice solo lo cambiado y el total (CA-04.20)", () => {
    expect(prompt).toContain("di SOLO lo que cambió y el total con IVA incluido");
    expect(prompt).not.toContain("repite la confirmación");
  });
  it("al finalizar solo menciona el enlace y se despide (CA-04.21)", () => {
    expect(prompt).toContain("di ÚNICAMENTE que el enlace de su cotización está en pantalla y despídete");
    expect(prompt).not.toContain("lee el folio");
  });
  it("producto exacto con cantidad se agrega sin confirmar, aunque llegue en varias frases (CA-04.13)", () => {
    expect(prompt).toContain("en una o en varias frases");
    expect(prompt).toContain('Nunca preguntes "¿es correcto?"');
  });
});
