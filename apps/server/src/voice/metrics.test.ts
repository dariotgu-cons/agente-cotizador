import { describe, expect, it } from "vitest";
import { createMetricsTracker } from "./metrics.js";

describe("métricas de voz (T-2.6)", () => {
  it("mide fin de habla -> primer audio y la duración", () => {
    let t = 1000;
    const m = createMetricsTracker("s1", () => t);
    m.paulaAudio(); // saludo: sin habla previa, no cuenta
    t = 2000; m.clientSpeech();
    t = 2300; m.clientSpeech();
    t = 3100; m.paulaAudio();
    t = 3500; m.paulaAudio(); // segundo chunk del mismo turno: no cuenta
    m.turnEnd();
    t = 11000;
    const r = m.finish();
    expect(r.latencias_ms).toEqual([800]);
    expect(r.duracion_s).toBe(10);
    expect(JSON.stringify(r)).not.toMatch(/audio|texto|correo/);
  });
  it("descarta la medición si el turno se interrumpe", () => {
    let t = 0;
    const m = createMetricsTracker("s2", () => t);
    m.clientSpeech(); m.turnEnd(); t = 500; m.paulaAudio();
    expect(m.finish().latencias_ms).toEqual([]);
  });
});
