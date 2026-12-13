import { describe, it, expect } from "vitest";
import { loadCatalogo, TRAMOS, CONFIG, estadoInventario } from "../seed/data.js";

const cat = loadCatalogo();

describe("seed T-1.2", () => {
  it("CA-01.8: 30 productos, 5 categorías, SKU únicos, todos con imagen", () => {
    expect(cat).toHaveLength(30);
    expect(new Set(cat.map((p) => p.sku)).size).toBe(30);
    expect(new Set(cat.map((p) => p.categoria)).size).toBe(5);
    expect(cat.every((p) => p.imagen_url.length > 0)).toBe(true);
    expect(cat.every((p) => p.sinonimos.length > 0)).toBe(true);
  });

  it("RN-01.6: sinónimos regionales en el seed", () => {
    expect(cat.every((p) => p.sinonimos.length >= 3)).toBe(true);
    expect(cat.find((p) => p.sku === "BLO-005")!.sinonimos).toContain("grava");
  });

  it("existencias: 25 disponibles, 3 bajo, 2 agotados (SPEC-06)", () => {
    const c = { disponible: 0, bajo: 0, agotado: 0 };
    for (const p of cat) c[estadoInventario(p.existencia, p.existencia_minima)]++;
    expect(c).toEqual({ disponible: 25, bajo: 3, agotado: 2 });
  });

  it("precios semilla y tramos de SPEC-02", () => {
    const precio = (s: string) => cat.find((p) => p.sku === s)?.precio_base;
    expect(precio("CEM-001")).toBe("9.75");
    expect(precio("ACE-001")).toBe("4.20");
    expect(precio("BLO-001")).toBe("0.85");
    expect(TRAMOS["CEM-001"]).toEqual([{ cantidadMin: "20", pct: "0.0500" }, { cantidadMin: "100", pct: "0.0800" }]);
    expect(TRAMOS["ACE-001"]!.map((t) => t.pct)).toEqual(["0.0300", "0.0700"]);
    expect(TRAMOS["BLO-001"]!.map((t) => t.cantidadMin)).toEqual(["500", "1000"]);
  });

  it("configuración trae los parámetros de las specs; correo yopmail (DEC-30)", () => {
    for (const k of ["iva_pct", "vigencia_dias", "max_resultados_busqueda", "moneda", "max_lineas",
      "max_tarjetas_sugeridas", "max_alternativas_agotado", "voz_paula", "silencio_seg", "duracion_max_min",
      "sesiones_por_ip_hora", "sesiones_simultaneas", "contacto_telefono", "contacto_correo", "nombre_empresa",
      "sesion_horas", "max_intentos_login", "bloqueo_minutos", "max_imagen_mb"]) expect(CONFIG).toHaveProperty(k);
    expect(CONFIG.contacto_correo).toMatch(/@yopmail\.com$/);
  });

  it("parámetros nuevos de SPEC-03 (RN-03.21, RN-03.23, DEC-43)", () => {
    expect(CONFIG).not.toHaveProperty("modo_microfono_defecto"); // DEC-43
    expect(CONFIG.umbral_voz).toBe("500");
    expect(CONFIG.espera_tool_ms).toBe("1500");
  });
});
