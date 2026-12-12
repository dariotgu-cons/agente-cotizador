/// <reference types="node" />
// RN-04.19 / CA-04.15: verificación automática de contraste (WCAG) y alto de botones sobre styles.css e index.html.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");
const css = leer("../styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
const html = leer("../../index.html");

const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, cuerpo]) => ({
  selector: selector!.trim(),
  props: new Map(
    cuerpo!
      .split(";")
      .filter((d) => d.includes(":"))
      .map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()] as const),
  ),
}));
const vars = new Map(reglas.find((r) => r.selector === ":root")!.props);

function color(valor: string): string {
  const v = /^var\((--[\w-]+)\)$/.exec(valor);
  const c = v ? vars.get(v[1]!)! : valor;
  const corto = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c);
  const largo = corto ? `#${corto[1]}${corto[1]}${corto[2]}${corto[2]}${corto[3]}${corto[3]}` : c;
  if (!/^#[0-9a-f]{6}$/i.test(largo)) throw new Error(`color no verificable: ${valor}`);
  return largo;
}

function contraste(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Superficies sobre las que puede caer un texto sin fondo propio. */
const SUPERFICIES = ["var(--bg)", "var(--card)", "#fff3c4"];

describe("CA-04.15 contraste 4.5:1", () => {
  const pares: [string, string, string][] = [];
  for (const r of reglas) {
    const c = r.props.get("color");
    if (!c || c === "inherit") continue;
    const fondo = (r.props.get("background") ?? "").split(" ")[0]!;
    const fondos = fondo && fondo !== "transparent" ? [fondo] : SUPERFICIES;
    // texto blanco: solo tiene sentido sobre su propio fondo
    for (const f of fondos) pares.push([r.selector, c, f]);
  }
  // el botón presionado y el del mensaje propio cambian de fondo heredando el texto
  pares.push([".ptt[aria-pressed=true]", "var(--brand-ink)", "var(--ok)"]);
  pares.push(["::placeholder", "var(--muted)", "var(--card)"]);

  it.each(pares)("%s: %s sobre %s", (_s, texto, fondo) => {
    expect(contraste(color(texto), color(fondo))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("CA-04.15 botones de al menos 48 px", () => {
  const alto = (selector: string) => Number.parseInt(reglas.find((r) => r.selector === selector)?.props.get("min-height") ?? "0", 10);

  it.each([".btn", ".ptt", ".modo", ".hoja__cabeza", ".campo"])("%s", (s) => {
    expect(alto(s)).toBeGreaterThanOrEqual(48);
  });

  it("todo botón o campo de la página usa una de esas clases", () => {
    const controles = [...html.matchAll(/<(button|a|input)\b[^>]*>/g)].map((m) => m[0]).filter((t) => !t.includes('type="checkbox"'));
    expect(controles.length).toBeGreaterThan(5);
    for (const t of controles) expect(t).toMatch(/class="[^"]*\b(btn|hoja__cabeza|campo)\b/);
  });

  it("existen los botones de RN-03.24 y RN-04.18", () => {
    expect(html).toContain("Prefiero escribir");
    expect(html).toContain("Confirmar cotización");
  });
});
