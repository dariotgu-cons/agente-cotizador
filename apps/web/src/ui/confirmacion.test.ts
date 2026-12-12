import { describe, expect, it } from "vitest";
import { TEXTO_CONFIRMAR, esRechazo, parseCotizacion } from "./model.js";
import { renderResumen } from "./render.js";

describe("RN-04.18 resumen de confirmación en pantalla", () => {
  it("muestra todas las líneas (producto, cantidad, total de línea) y el total", () => {
    const cot = parseCotizacion({
      lineas: [1, 2, 3, 4].map((i) => ({ sku: `S${i}`, nombre: `Prod ${i}`, unidad: "saco", cantidad: i, neto: `${i}0.00` })),
      totales: { subtotal_neto: "100.00", iva: "13.00", total: "113.00" },
    });
    const html = renderResumen(cot);
    expect(html.match(/<li/g)).toHaveLength(5);
    expect(html).toContain("4 saco · Prod 4");
    expect(html).toContain("$40.00");
    expect(html).toContain("$113.00");
  });

  it("el botón manda un sí explícito por el contrato de texto (RN-04.18a)", () => {
    expect(TEXTO_CONFIRMAR).toBe("Sí, confirmo la cotización.");
  });
});

describe("RN-04.18a rechazo", () => {
  it("'no' o 'cambiar' retiran el botón; un sí no", () => {
    for (const t of ["No", "no, cambia el cemento", "Cambiar", "¡No!"]) expect(esRechazo(t)).toBe(true);
    for (const t of ["Sí", "nosotros la confirmamos", "Sí, confirmo la cotización."]) expect(esRechazo(t)).toBe(false);
  });
});
