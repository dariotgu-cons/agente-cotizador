/// <reference types="node" />
// DEC-42: área de imagen de materiales siempre visible (RN-04.20, RN-04.21; CA-04.16, CA-04.17).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  VISOR_REPOSO,
  parseCotizacion,
  parseTarjetas,
  visorTrasCotizacion,
  visorTrasSugerencias,
} from "./model.js";
import { renderLineas, renderVisor } from "./render.js";

const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");
const html = leer("../../index.html");
const css = leer("../styles.css");

const linea = (sku: string, cantidad: number, imagen_url: string | null = `/img/${sku}.jpg`) => ({
  sku,
  nombre: `Material ${sku}`,
  unidad: "saco",
  cantidad,
  imagen_url,
});
const cot = (...lineas: ReturnType<typeof linea>[]) => parseCotizacion({ lineas });
const tarjetas = (n: number) =>
  parseTarjetas(Array.from({ length: n }, (_, i) => ({ sku: `T${i}`, nombre: `Sugerido ${i}`, precio_unitario: "1.00", imagen_url: `/img/T${i}.jpg`, existencia: 7 })));

describe("CA-04.16 el área de imagen está siempre en pantalla (RN-04.20)", () => {
  it("va fuera del área que se desplaza, sin ocultarse, antes de las líneas", () => {
    const etiqueta = /<section\b[^>]*id="visor"[^>]*>/.exec(html)?.[0];
    expect(etiqueta).toBeDefined();
    expect(etiqueta).not.toContain("hidden");
    expect(html.indexOf('id="visor"')).toBeLessThan(html.indexOf("<main"));
    expect(/<section\b[^>]*id="visor"[\s\S]*?<\/section>/.exec(html)![0]).toContain('id="tarjetas"');
  });

  it("tiene alto fijo y no se encoge, para que no haya saltos", () => {
    const regla = /\.visor\s*\{([^}]*)\}/.exec(css)![1]!;
    expect(regla).toMatch(/(^|;)\s*height:\s*clamp\(/);
    expect(regla).toContain("flex: none");
  });

  it("en reposo muestra un marcador genérico", () => {
    const h = renderVisor(VISOR_REPOSO);
    expect(h).toContain("foto__marca");
    expect(h).toContain("Aquí verás los materiales");
    expect(h).not.toContain("<img");
  });
});

describe("CA-04.17 qué muestra el área (RN-04.21)", () => {
  it("con sugerencias muestra hasta 3 imágenes, sin existencias", () => {
    const h = renderVisor(visorTrasSugerencias(VISOR_REPOSO, tarjetas(4)));
    expect(h.match(/<img/g)).toHaveLength(3);
    expect(h).not.toMatch(/existencia|disponible/i);
  });

  it("una búsqueda vacía no borra lo que se veía", () => {
    const previo = visorTrasSugerencias(VISOR_REPOSO, tarjetas(2));
    expect(visorTrasSugerencias(previo, [])).toBe(previo);
  });

  it("muestra el último material agregado o cambiado", () => {
    const a = cot(linea("A", 1));
    const ab = cot(linea("A", 1), linea("B", 2));
    expect(renderVisor(visorTrasCotizacion(VISOR_REPOSO, null, a))).toContain('src="/img/A.jpg"');
    const conB = visorTrasCotizacion(visorTrasSugerencias(VISOR_REPOSO, tarjetas(3)), a, ab);
    expect(renderVisor(conB)).toContain('src="/img/B.jpg"');
    expect(renderVisor(conB)).not.toContain("T0.jpg");
    expect(renderVisor(visorTrasCotizacion(conB, ab, cot(linea("A", 5), linea("B", 2))))).toContain('src="/img/A.jpg"');
  });

  it("sin cambios de líneas conserva lo mostrado; si se quita el material, pasa al que queda o al reposo", () => {
    const ab = cot(linea("A", 1), linea("B", 2));
    const b = visorTrasCotizacion(VISOR_REPOSO, null, ab);
    expect(visorTrasCotizacion(b, ab, ab)).toEqual(b);
    const soloA = visorTrasCotizacion(b, ab, cot(linea("A", 1)));
    expect(renderVisor(soloA)).toContain('src="/img/A.jpg"');
    expect(visorTrasCotizacion(soloA, cot(linea("A", 1)), cot())).toEqual(VISOR_REPOSO);
  });

  it("sin imagen_url hay marcador con el nombre; con imagen, el marcador queda debajo por si falla", () => {
    const sin = renderVisor(visorTrasCotizacion(VISOR_REPOSO, null, cot(linea("A", 1, null))));
    expect(sin).toContain("Sin imagen");
    expect(sin).toContain("Material A");
    expect(sin).not.toContain("<img");
    const con = renderVisor(visorTrasCotizacion(VISOR_REPOSO, null, cot(linea("A", 1))));
    expect(con.indexOf("foto__marca")).toBeGreaterThan(-1);
    expect(con.indexOf("foto__marca")).toBeLessThan(con.indexOf("<img"));
  });

  it("cada línea lleva miniatura o marcador", () => {
    const h = renderLineas(cot(linea("A", 1), linea("B", 1, null)));
    expect(h.match(/class="foto linea__img"/g)).toHaveLength(2);
    expect(h.match(/<img/g)).toHaveLength(1);
  });
});
