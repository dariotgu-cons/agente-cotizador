/// <reference types="node" />
// DEC-41: interfaz simple. Los materiales son el contenido principal y la conversación no se muestra.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const tag = (id: string) => new RegExp(`<[a-z]+\\b[^>]*\\bid="${id}"[^>]*>`).exec(html)?.[0];

describe("CA-03.14 barra de controles de la conversación (RN-03.20, DEC-43)", () => {
  const controles = /id="controles"[\s\S]*?<\/div>/.exec(html)![0];

  it("tiene tres botones: micrófono, teclado y asesora, en la barra fija", () => {
    expect(/<footer[\s\S]*<\/footer>/.exec(html)![0]).toContain('id="controles"');
    expect([...controles.matchAll(/<button[^>]*\bid="([\w-]+)"/g)].map((m) => m[1])).toEqual([
      "btn-mic",
      "btn-escribir",
      "btn-asesora",
    ]);
    expect(controles).toContain("Prefiero escribir");
    expect(controles).toContain("Hablar con una asesora");
  });

  it("aparece al iniciar la conversación y el micrófono está activo por defecto", () => {
    expect(tag("controles")).toContain("hidden");
    expect(tag("btn-mic")).toContain('data-silenciado="false"');
  });

  it("no queda rastro de presionar para hablar", () => {
    expect(html).not.toMatch(/presionar|type="checkbox"|btn-ptt/i);
  });
});

describe("RN-03.24 la conversación no se muestra en pantalla", () => {
  it("no hay lista de conversación", () => {
    expect(html).not.toMatch(/id="mensajes"|aria-label="Conversación"/);
  });

  it.each(["estado", "mensaje", "tarjetas", "confirmacion", "form-correo", "correo-guardado", "btn-corregir", "btn-escribir", "form-texto"])("conserva #%s", (id) => {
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
