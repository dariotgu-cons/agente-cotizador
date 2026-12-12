import { describe, expect, it } from "vitest";
import { floatToPcm16, pcm16ToFloat, resample, toCapturePcm16 } from "./pcm.js";

describe("pcm", () => {
  it("convierte 48 kHz a 16 kHz (tercera parte de muestras)", () => {
    const out = toCapturePcm16(new Float32Array(4800).fill(0.5), 48000);
    expect(out.length).toBe(1600);
    expect(out[0]).toBe(Math.round(0.5 * 0x7fff));
  });
  it("satura fuera de rango", () => {
    expect(Array.from(floatToPcm16(new Float32Array([2, -2, 0])))).toEqual([32767, -32768, 0]);
  });
  it("ida y vuelta PCM16 conserva la señal", () => {
    const back = pcm16ToFloat(floatToPcm16(new Float32Array([0.25, -0.25])));
    expect(back[0]).toBeCloseTo(0.25, 3);
    expect(back[1]).toBeCloseTo(-0.25, 3);
  });
  it("no remuestrea si la tasa coincide", () => {
    const a = new Float32Array([1, 2]);
    expect(resample(a, 16000, 16000)).toBe(a);
  });
});
