import { describe, expect, it } from "vitest";
import { leerCorreoValido, pedirCorreo, type CotizacionDeps } from "../src/tools/cotizacion.js";

function depsCon(correo: string | null) {
  const guardados: string[] = [];
  const deps = {
    conversacionId: "c1",
    cotizaciones: { guardarCorreo: async (_c: string, m: string) => { guardados.push(m); } },
    solicitarCorreo: async () => correo,
  } as unknown as CotizacionDeps;
  return { deps, guardados };
}

describe("pedir_correo valida formato (DEC-11, DEC-30)", () => {
  it("guarda un correo válido", async () => {
    const { deps, guardados } = depsCon("ana@yopmail.com");
    expect(await pedirCorreo(deps, { motivo: "cotizacion" })).toEqual({ correo: "ana@yopmail.com" });
    expect(guardados).toEqual(["ana@yopmail.com"]);
  });
  it("rechaza un correo inválido sin guardarlo", async () => {
    const { deps, guardados } = depsCon("ana@@yopmail");
    expect(await pedirCorreo(deps, { motivo: "cotizacion" })).toEqual({ omitido: true, correo_invalido: true });
    expect(guardados).toEqual([]);
  });
  it("sigue siendo opcional", async () => {
    const { deps, guardados } = depsCon(null);
    expect(await pedirCorreo(deps, { motivo: "cotizacion" })).toEqual({ omitido: true });
    expect(guardados).toEqual([]);
  });
});

describe("CA-03.13 correo dictado (RN-03.15, DEC-64)", () => {
  function espiado(escrito: string | null = null) {
    const d = depsCon(escrito);
    let campos = 0;
    d.deps.solicitarCorreo = async () => (campos++, escrito);
    return { ...d, campos: () => campos };
  }

  it("uno válido se guarda sin abrir el campo", async () => {
    const { deps, guardados, campos } = espiado();
    expect(await pedirCorreo(deps, { motivo: "cotizacion", correo: "ana@yopmail.com" })).toEqual({ correo: "ana@yopmail.com" });
    expect(guardados).toEqual(["ana@yopmail.com"]);
    expect(campos()).toBe(0);
  });
  it.each(["anayopmail.com", "", undefined])("sin '@' o no entendido (%s) abre el campo", async (correo) => {
    const { deps, guardados, campos } = espiado("luis@yopmail.com");
    expect(await pedirCorreo(deps, { motivo: "cotizacion", correo })).toEqual({ correo: "luis@yopmail.com" });
    expect(guardados).toEqual(["luis@yopmail.com"]);
    expect(campos()).toBe(1);
  });
});

describe("chat: leerCorreoValido", () => {
  const secuencia = (xs: string[]) => async () => xs.shift() ?? "";
  it("vuelve a pedir si es inválido", async () => {
    const avisos: string[] = [];
    const r = await leerCorreoValido(secuencia(["malo", "luis@yopmail.com"]), (m) => avisos.push(m));
    expect(r).toBe("luis@yopmail.com");
    expect(avisos).toHaveLength(1);
  });
  it("vacío omite", async () => {
    expect(await leerCorreoValido(secuencia(["  "]), () => {})).toBeNull();
  });
  it("se rinde tras 3 intentos inválidos", async () => {
    expect(await leerCorreoValido(secuencia(["a", "b", "c"]), () => {})).toBeNull();
  });
});
