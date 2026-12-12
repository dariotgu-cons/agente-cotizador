import { describe, expect, it } from "vitest";
import { MAX_MENSAJES, TEXTO_CONFIRMAR, agregarMensaje, esRechazo, parseCotizacion, type MensajeVista } from "./model.js";
import { renderMensajes, renderResumen } from "./render.js";

describe("RN-03.24 conversación en texto", () => {
  it("agrega cada transcripción una vez y descarta lo inválido", () => {
    let m: MensajeVista[] = agregarMensaje([], { role: "user", text: "hola" });
    m = agregarMensaje(m, { role: "paula", text: "¿Qué necesitas?" });
    m = agregarMensaje(m, { role: "otro", text: "x" });
    m = agregarMensaje(m, { role: "user", text: "  " });
    expect(m).toEqual([
      { role: "user", text: "hola" },
      { role: "paula", text: "¿Qué necesitas?" },
    ]);
  });

  it("conserva solo los últimos mensajes y escapa el texto", () => {
    let m: MensajeVista[] = [];
    for (let i = 0; i < MAX_MENSAJES + 3; i++) m = agregarMensaje(m, { role: "user", text: `<b>${i}</b>` });
    expect(m).toHaveLength(MAX_MENSAJES);
    expect(renderMensajes(m)).not.toContain("<b>");
  });
});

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
