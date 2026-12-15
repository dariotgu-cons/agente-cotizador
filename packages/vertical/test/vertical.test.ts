import { mkdirSync, mkdtempSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cargarVertical, validarPaquete, VERTICALES_DIR } from "../src/index.js";

function nuevoRoot() {
  const root = mkdtempSync(join(tmpdir(), "vert-"));
  cpSync(join(VERTICALES_DIR, "_plantilla"), join(root, "demo"), { recursive: true });
  const cfg = JSON.parse(require_json(join(root, "demo", "vertical.json")));
  cfg.id = "demo";
  writeFileSync(join(root, "demo", "vertical.json"), JSON.stringify(cfg));
  return root;
}
import { readFileSync } from "node:fs";
const require_json = (p: string) => readFileSync(p, "utf8");

const HEADER = "sku,nombre,descripcion,categoria,unidad,precio_base,cantidad_minima,multiplo,permite_decimal,sinonimos,existencia,existencia_minima,imagen_url,marca";
const fila = (sku: string, unidad: string, precio: string) =>
  `${sku},N,D,C,${unidad},${precio},1,1,false,,1,1,imagenes/logo.svg,X`;

describe("validador de paquetes (SPEC-08)", () => {
  it("la plantilla es válida", () => {
    expect(validarPaquete("_plantilla").errores).toEqual([]);
  });

  it("CA-08.2: SKU repetido, unidad no permitida y precio 9.755, cada uno con su fila", () => {
    const root = nuevoRoot();
    writeFileSync(
      join(root, "demo", "catalogo.csv"),
      [HEADER, fila("AA-1", "unidad", "5.00"), fila("AA-1", "unidad", "5.00"), fila("BB-2", "tonel", "5.00"), fila("CC-3", "unidad", "9.755")].join("\n"),
    );
    const { errores } = validarPaquete("demo", root);
    expect(errores.find((e) => e.campo === "sku" && /repetido/.test(e.mensaje))?.fila).toBe(3);
    expect(errores.find((e) => e.campo === "unidad")?.fila).toBe(4);
    expect(errores.find((e) => e.campo === "precio_base")?.fila).toBe(5);
    expect(errores).toHaveLength(3);
  });

  it("RN-08.2: clave `trato` es rechazada", () => {
    const root = nuevoRoot();
    const p = join(root, "demo", "vertical.json");
    const cfg = JSON.parse(readFileSync(p, "utf8"));
    cfg.trato = "usted";
    writeFileSync(p, JSON.stringify(cfg));
    expect(validarPaquete("demo", root).errores[0]).toMatchObject({ archivo: "vertical.json" });
  });

  it("RN-08.4: moneda fuera de tabla, monto en dominio.md y falta de guion", () => {
    const root = nuevoRoot();
    const p = join(root, "demo", "vertical.json");
    const cfg = JSON.parse(readFileSync(p, "utf8"));
    cfg.region.moneda = "EUR";
    writeFileSync(p, JSON.stringify(cfg));
    writeFileSync(join(root, "demo", "dominio.md"), "el cemento cuesta 9.75\n");
    mkdirSync(join(root, "demo", "x"));
    const { errores } = validarPaquete("demo", root);
    expect(errores.some((e) => e.campo === "region.moneda")).toBe(true);
    expect(errores.some((e) => e.archivo === "dominio.md" && e.fila === 1)).toBe(true);
  });

  it("RN-08.5: variante hereda archivos y exige tasa con otra moneda", () => {
    const root = nuevoRoot();
    mkdirSync(join(root, "var"));
    writeFileSync(join(root, "var", "vertical.json"), JSON.stringify({ id: "var", extiende: "demo", region: { moneda: "GTQ" } }));
    expect(validarPaquete("var", root).errores.map((e) => e.campo)).toEqual(["tasa_conversion"]);
    writeFileSync(join(root, "var", "vertical.json"), JSON.stringify({ id: "var", extiende: "demo", tasa_conversion: "7.80", region: { moneda: "GTQ" } }));
    const r = validarPaquete("var", root);
    expect(r.errores).toEqual([]);
    expect(r.paquete?.config.region.moneda).toBe("GTQ");
    expect(r.paquete?.catalogo).toHaveLength(1);
  });

  it("CA-08.13: estilo_venta admite directa o consultiva y rechaza otro valor", () => {
    const root = nuevoRoot();
    const p = join(root, "demo", "vertical.json");
    const cfg = JSON.parse(readFileSync(p, "utf8"));
    for (const estilo of [undefined, "directa", "consultiva"]) {
      cfg.agente.estilo_venta = estilo;
      writeFileSync(p, JSON.stringify(cfg));
      expect(validarPaquete("demo", root).errores).toEqual([]);
    }
    cfg.agente.estilo_venta = "agresiva";
    writeFileSync(p, JSON.stringify(cfg));
    expect(validarPaquete("demo", root).errores[0]).toMatchObject({ archivo: "vertical.json", campo: "agente.estilo_venta" });
  });

  it("DEC-63: Compucenter es consultiva y construcción queda en directa", () => {
    expect(cargarVertical("compucenter-mx").config.agente.estilo_venta).toBe("consultiva");
    for (const id of ["construccion", "construccion-mx"]) expect(cargarVertical(id).config.agente.estilo_venta).toBeUndefined();
  });

  it("RN-08.1: paquete inexistente lista los disponibles", () => {
    expect(() => cargarVertical("nada")).toThrow(/Disponibles/);
  });
});
