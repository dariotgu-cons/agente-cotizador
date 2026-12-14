/// <reference types="node" />
// Cotizaciones en el panel (T-3.5): RN-07.12 a RN-07.14, RN-07.16.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fecha, porcentaje, ruta, type Cotizacion, type CotizacionResumen } from "./model.js";
import { renderCotizaciones, vistaCotizacion, vistaCotizaciones } from "./views-cotizaciones.js";

const resumen: CotizacionResumen = {
  folio: "COT-2026-0001", fecha: "2026-12-14T03:00:00.000Z", cliente: "Ana <b>", empresa: null, total: "1110.18", moneda: "USD",
  estado: "enviada", vigente_hasta: "2026-12-28", sujeto_disponibilidad: true,
};

const detalle: Cotizacion = {
  ...resumen,
  subtotal_neto: "982.46", iva: "127.72", iva_pct: "0.1300", impuesto_nombre: "IVA", url_publica: "http://x.test/c/tok",
  lineas: [{
    sku: "CEM-001", nombre: "Cemento gris", unidad: "saco", cantidad: "100.00", precio_unitario: "9.75",
    bruto: "975.00", pct_descuento: "0.0500", descuento: "48.75", neto: "926.25", sujeto_disponibilidad: true,
  }],
  mensajes: [
    { rol: "cliente", contenido: "Quiero <cemento>", fecha: "2026-12-14T02:59:00.000Z" },
    { rol: "paula", contenido: "Claro", fecha: "2026-12-14T02:59:01.000Z" },
  ],
};

describe("rutas y formato", () => {
  it.each([
    ["/admin/cotizaciones", { vista: "cotizaciones" }],
    ["/admin/cotizaciones/", { vista: "cotizaciones" }],
    ["/admin/cotizaciones/COT-2026-0001", { vista: "cotizacion", folio: "COT-2026-0001" }],
  ])("%s", (path, esperado) => expect(ruta(path)).toEqual(esperado));

  it("la fecha es la de El Salvador y el porcentaje sale del string", () => {
    expect(fecha("2026-12-14T03:00:00.000Z")).toBe("2026-12-13");
    expect(porcentaje("0.0500")).toBe("5");
    expect(porcentaje("0.1250")).toBe("12.5");
    expect(porcentaje("0.1300")).toBe("13");
  });
});

describe("pantallas de cotizaciones", () => {
  it("RN-07.12 filtro por estado y columnas", () => {
    const filtro = vistaCotizaciones("vencida");
    expect(filtro).toContain('name="estado"');
    expect(filtro).toContain('value="vencida" selected');
    const tabla = renderCotizaciones([resumen]);
    for (const c of ["Folio", "Fecha", "Cliente", "Empresa", "Total", "Estado", "Disponibilidad"]) {
      expect(tabla).toContain(`data-label="${c}"`);
    }
    expect(tabla).toContain('href="/admin/cotizaciones/COT-2026-0001"');
    expect(tabla).toContain("$1,110.18");
    expect(tabla).toContain("2026-12-13");
    expect(tabla).toContain("Ana &lt;b&gt;");
    expect(tabla).toContain("Sujeta a disponibilidad");
    expect(renderCotizaciones([])).toContain("No hay cotizaciones");
  });

  it("RN-07.13 líneas, montos, transcripción y enlace público", () => {
    const html = vistaCotizacion(detalle);
    for (const t of ["Cemento gris", "$9.75", "$926.25", "-5% por volumen", "Sujeto a disponibilidad",
      "$982.46", "IVA (13%)", "$127.72", "$1,110.18", "Quiero &lt;cemento&gt;", "Claro"]) {
      expect(html).toContain(t);
    }
    expect(html).toMatch(/href="http:\/\/x\.test\/c\/tok" target="_blank" rel="noopener"/);
    expect(html).not.toContain("<input");
  });

  it("RN-07.14 el botón de aceptar solo aparece en las enviadas", () => {
    expect(vistaCotizacion(detalle)).toContain('data-accion="aceptar"');
    for (const estado of ["aceptada", "vencida"] as const) {
      expect(vistaCotizacion({ ...detalle, estado })).not.toContain('data-accion="aceptar"');
    }
  });

  it("RN-07.16 el panel navega entre productos y cotizaciones", () => {
    const html = readFileSync(new URL("../../admin.html", import.meta.url), "utf8");
    expect(html).toContain('href="/admin/cotizaciones" data-link');
  });
});
