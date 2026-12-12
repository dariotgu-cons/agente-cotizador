import { describe, expect, it } from "vitest";
import { mediana, resumir } from "./calidad-voz.js";

describe("calidad-voz", () => {
  it("calcula medianas y compara con metas", () => {
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([1, 2, 3, 4])).toBe(2.5);
    const r = resumir([{ sessionId: "a", duracion_s: 100, latencias_ms: [900, 1100] }]);
    expect(r.cumpleLatencia).toBe(true);
    expect(r.cumpleDuracion).toBe(true);
    expect(r.cumpleCantidad).toBe(false);
  });
});
