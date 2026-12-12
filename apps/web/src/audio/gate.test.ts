import { describe, expect, it } from "vitest";
import { EchoGate } from "./gate.js";

const MS = 20;
const bloque = (nivel: number) => new Float32Array(960).fill(nivel);
const audible = (x: Float32Array[]) => x.some((c) => c.some((v) => v !== 0));

/** Alimenta `n` bloques y devuelve todo lo que sale. */
function dar(g: EchoGate, n: number, mic: number, ref: number | null): Float32Array[] {
  const out: Float32Array[] = [];
  for (let i = 0; i < n; i++) out.push(...g.process(bloque(mic), MS, ref));
  return out;
}

describe("compuerta de eco (RN-03.8, CA-03.2)", () => {
  it("si Paula no suena, pasa todo tal cual", () => {
    const g = new EchoGate();
    expect(dar(g, 1, 0.005, 0)[0]![0]).toBeCloseTo(0.005);
  });

  it("mientras Paula suena, su eco y el ruido salen como silencio del mismo largo", () => {
    const g = new EchoGate();
    const out = [...dar(g, 100, 0.05, 0.2), ...dar(g, 20, 0.02, 0.2)];
    expect(out).toHaveLength(120);
    expect(audible(out)).toBe(false);
  });

  it("un golpe corto no abre la compuerta", () => {
    const g = new EchoGate();
    dar(g, 50, 0.02, 0.2);
    const out = [...dar(g, 2, 0.5, 0.2), ...dar(g, 5, 0.02, 0.2)];
    expect(out).toHaveLength(7);
    expect(audible(out)).toBe(false);
  });

  it("la voz que supera claramente el eco pasa completa y en menos de 300 ms", () => {
    const g = new EchoGate();
    dar(g, 100, 0.03, 0.2);
    const out: Float32Array[] = [];
    let bloques = 0;
    while (!audible(out) && bloques < 50) {
      out.push(...g.process(bloque(0.15), MS, 0.2));
      bloques++;
    }
    expect(bloques * MS).toBeLessThan(300);
    expect(out).toHaveLength(bloques); // no se pierde el arranque de la frase
    expect(out.every((c) => c[0]! > 0)).toBe(true);
    // las pausas entre palabras no la vuelven a cerrar
    dar(g, 10, 0.001, 0.2);
    expect(audible(dar(g, 1, 0.1, 0.2))).toBe(true);
  });

  it("sigue cerrada mientras llega la cola del eco y luego deja pasar", () => {
    const g = new EchoGate();
    dar(g, 50, 0.05, 0.2);
    expect(audible(dar(g, 5, 0.05, 0))).toBe(false);
    dar(g, 30, 0.001, 0);
    expect(audible(dar(g, 1, 0.02, 0))).toBe(true);
  });

  it("sin referencia (presionar para hablar) no filtra nada, ni justo después de que sonó Paula", () => {
    const g = new EchoGate();
    dar(g, 50, 0.05, 0.2);
    expect(audible(dar(g, 1, 0.01, null))).toBe(true);
  });
});
