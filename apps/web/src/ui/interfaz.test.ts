/// <reference types="node" />
// DEC-41: interfaz simple. Los materiales son el contenido principal y la conversación no se muestra.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_MIC_MODE } from "../audio/mic-mode.js";
import { modoDesdeCasilla } from "./model.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const tag = (id: string) => new RegExp(`<[a-z]+\\b[^>]*\\bid="${id}"[^>]*>`).exec(html)?.[0];

describe("CA-03.14 casilla Presionar para hablar (RN-03.20)", () => {
  it("existe desmarcada y es el único control del modo", () => {
    expect(tag("chk-presionar")).toContain('type="checkbox"');
    expect(tag("chk-presionar")).not.toContain("checked");
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
    expect(html).not.toContain("Conversación continua");
  });

  it("desmarcada es conversación continua (el modo por defecto); marcada, presionar", () => {
    expect(modoDesdeCasilla(false)).toBe("continua");
    expect(modoDesdeCasilla(false)).toBe(DEFAULT_MIC_MODE);
    expect(modoDesdeCasilla(true)).toBe("presionar");
  });
});

describe("RN-03.24 la conversación no se muestra en pantalla", () => {
  it("no hay lista de conversación", () => {
    expect(html).not.toMatch(/id="mensajes"|aria-label="Conversación"/);
  });

  it.each(["estado", "mensaje", "tarjetas", "confirmacion", "form-correo", "btn-escribir", "form-texto"])("conserva #%s", (id) => {
    expect(tag(id)).toBeDefined();
  });
});

describe("RN-04.9, RN-04.11 la cotización es el contenido principal", () => {
  it("las líneas van en <main>, sin hoja que desplegar", () => {
    const main = /<main[\s\S]*<\/main>/.exec(html)![0];
    for (const id of ["lineas", "desglose", "vacia"]) expect(main).toContain(`id="${id}"`);
    expect(html).not.toContain("hoja");
  });

  it("el total queda en la barra fija, fuera del área que se desplaza", () => {
    const barra = /<footer[\s\S]*<\/footer>/.exec(html)![0];
    expect(barra).toContain('id="total"');
  });
});
