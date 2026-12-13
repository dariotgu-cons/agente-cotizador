import { describe, expect, it } from "vitest";
import { calcularCotizacion } from "../../../../packages/agent/src/pricing.js";
import { esCorreoValido, formatMoney, lineasCambiadas, parseCotizacion, parseTarjetas } from "./model.js";
import { renderLineas, renderTarjetas } from "./render.js";

const prod = (i: number) => ({ sku: `S${i}`, nombre: `Prod ${i}`, precio_unitario: "100.5", imagen_url: `https://x/${i}.jpg`, existencia: 99, estado_inventario: "disponible" });

describe("CA-04.7 tarjetas", () => {
  it("4 resultados muestran 3 tarjetas con imagen y sin existencias", () => {
    const t = parseTarjetas([1, 2, 3, 4].map(prod));
    expect(t).toHaveLength(3);
    const html = renderTarjetas(t);
    expect(html.match(/class="tarjeta"/g)).toHaveLength(3);
    expect(html).toContain("<img");
    expect(html).toContain("$100.50 + IVA");
    expect(html).not.toMatch(/existencia|disponible/i);
  });
});

describe("CA-04.10 sujeto a disponibilidad", () => {
  it("la etiqueta aparece en la línea marcada", () => {
    const cot = parseCotizacion({
      lineas: [
        { sku: "A", nombre: "Cemento", unidad: "saco", cantidad: 20, precio_unitario: "200.00", neto: "3800.00", pct_descuento: "0.05", sujeto_disponibilidad: true },
        { sku: "B", nombre: "Arena", unidad: "m3", cantidad: 1, precio_unitario: "50.00", neto: "50.00", pct_descuento: "0", sujeto_disponibilidad: false },
      ],
      totales: { subtotal_neto: "3850.00", iva: "616.00", total: "4466.00" },
    });
    const html = renderLineas(cot);
    expect(html.match(/Sujeto a disponibilidad/g)).toHaveLength(1);
    expect(html).toContain("-5% por volumen");
    expect(cot.total).toBe("4466.00");
  });
});

describe("RN-04.10 etiqueta de descuento con el dato real del servidor", () => {
  // CA-02.3: el motor de precios entrega pct_descuento como fracción ("0.05"), no como porcentaje.
  const reglas = [
    { sku: "A", tipo: "volumen" as const, cantidad_min: 20, pct: "0.0500", activa: true, vigente_desde: null, vigente_hasta: null },
    { sku: "A", tipo: "volumen" as const, cantidad_min: 100, pct: "0.0800", activa: true, vigente_desde: null, vigente_hasta: null },
    { sku: "A", tipo: "volumen" as const, cantidad_min: 500, pct: "0.1250", activa: true, vigente_desde: null, vigente_hasta: null },
  ];
  const html = (cantidad: number) => {
    const r = calcularCotizacion([{ sku: "A", cantidad, precio_unitario: "9.75" }], reglas, { iva_pct: "0.13" }, "2026-12-13");
    return renderLineas(parseCotizacion({ lineas: r.lineas }));
  };

  it.each([
    [20, "-5% por volumen"],
    [100, "-8% por volumen"],
    [500, "-12.5% por volumen"],
  ])("%i unidades muestran %s", (cantidad, etiqueta) => {
    expect(html(cantidad)).toContain(`>${etiqueta}<`);
  });

  it("sin descuento no hay etiqueta", () => {
    expect(html(19)).not.toContain("por volumen");
  });
});

describe("RN-04.13 resalte", () => {
  it("detecta líneas nuevas o con cantidad cambiada", () => {
    const base = (c: number) => parseCotizacion({ lineas: [{ sku: "A", cantidad: c }, { sku: "B", cantidad: 1 }] });
    expect(lineasCambiadas(null, base(1))).toEqual(["A", "B"]);
    expect(lineasCambiadas(base(1), base(2))).toEqual(["A"]);
  });
});

describe("CA-03.13 correo", () => {
  it("rechaza sin @ y acepta válido", () => {
    expect(esCorreoValido("juanyopmail.com")).toBe(false);
    expect(esCorreoValido("juan@yopmail.com")).toBe(true);
  });
});

describe("formatMoney", () => {
  it("formatea strings decimales sin flotantes", () => {
    expect(formatMoney("1234567.5")).toBe("$1,234,567.50");
  });
});
