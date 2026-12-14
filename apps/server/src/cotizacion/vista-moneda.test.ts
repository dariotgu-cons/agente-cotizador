// SPEC-10 en la página pública y el PDF (CA-10.3, CA-10.5, CA-10.6).
import { describe, expect, it } from "vitest";
import { ejemploA, HOY } from "./ejemplo-a.fixture.js";
import { renderPagina } from "./pagina.js";
import { vistaCotizacion } from "./vista.js";

const empresa = { nombre: "Demo", telefono: "+52 55 0000 0000", correo: "demo@yopmail.com", zona_horaria: "America/Mexico_City" };
const mx = ejemploA({
  moneda: "MXN", impuesto_nombre: "ISV", iva_pct: "0.1600", subtotal_neto: "6564.53", iva: "1050.32", total: "7614.85",
});

describe("moneda e impuesto en la vista pública", () => {
  const v = vistaCotizacion(mx, empresa, HOY);
  const html = renderPagina(v, "/c/x");

  it("CA-10.3: MXN muestra $7,614.85, Total (MXN) y la nota en pesos mexicanos; sin USD ni dólares", () => {
    expect(v.total).toBe("$7,614.85");
    expect(html).toContain("Total (MXN)");
    expect(v.notas[0]).toContain("Precios en pesos mexicanos (MXN).");
    expect(html).not.toMatch(/USD|dólares/);
  });

  it("CA-10.5: el impuesto se llama ISV, nunca IVA", () => {
    expect(v.iva_etiqueta).toBe("ISV 16%");
    expect(html).toContain("ISV 16%");
    expect(html).not.toMatch(/\bIVA\b/);
  });

  it("CA-10.4: una cotización en CRC se ve ₡1.246,67", () => {
    const crc = vistaCotizacion(ejemploA({ moneda: "CRC", total: "1246.67" }), empresa, HOY);
    expect(crc.total).toBe("₡1.246,67");
  });

  it("RN-10.7: la fecha de emisión usa la zona de la instancia", () => {
    // 02:30 UTC del 13 dic = 20:30 del 12 dic en México y en El Salvador
    expect(v.emitida).toBe("2026-12-12");
    expect(vistaCotizacion(mx, { ...empresa, zona_horaria: "Asia/Tokyo" }, HOY).emitida).toBe("2026-12-13");
  });
});
