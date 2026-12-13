import { describe, expect, it } from "vitest";
import { createMetricsTracker } from "./metrics.js";

function crear() {
  const reloj = { t: 0 };
  return { reloj, m: createMetricsTracker("s1", () => reloj.t) };
}

describe("métricas de voz (T-2.6, CA-03.11)", () => {
  it("mide desde el fin de la voz del cliente, no desde la transcripción, y la duración", () => {
    const { reloj, m } = crear();
    m.paulaAudio(); // saludo: sin voz previa, no cuenta
    m.turnEnd();
    reloj.t = 1000; m.clientVoice();
    reloj.t = 1300; m.clientVoice(); // último fragmento con voz
    reloj.t = 2390; m.clientWords(); // la transcripción llega tarde
    reloj.t = 2400; m.paulaAudio();
    m.turnEnd();
    reloj.t = 10000;
    const r = m.finish();
    expect(r.latencias_ms).toEqual([1100]);
    expect(r.duracion_s).toBe(10);
    expect(JSON.stringify(r)).not.toMatch(/audio|texto|correo/);
  });
  it("solo cuenta el primer audio del turno aunque el micrófono siga captando (eco)", () => {
    const { reloj, m } = crear();
    m.clientVoice(); m.clientWords();
    reloj.t = 900; m.paulaAudio();
    reloj.t = 1000; m.clientVoice();
    reloj.t = 1003; m.paulaAudio();
    m.turnEnd();
    expect(m.finish().latencias_ms).toEqual([900]);
  });
  it("acepta la transcripción que llega después del primer audio", () => {
    const { reloj, m } = crear();
    m.clientVoice();
    reloj.t = 700; m.paulaAudio();
    reloj.t = 750; m.clientWords();
    m.turnEnd();
    expect(m.finish().latencias_ms).toEqual([700]);
  });
  it("no cuenta ruido sin palabras (RN-03.21)", () => {
    const { reloj, m } = crear();
    m.clientVoice();
    reloj.t = 5000; m.paulaAudio();
    m.turnEnd();
    expect(m.finish().latencias_ms).toEqual([]);
  });
  it("descarta la voz pendiente cuando responde a un texto o aviso del sistema", () => {
    const { reloj, m } = crear();
    m.clientVoice(); m.clientWords(); m.discard();
    reloj.t = 12000; m.paulaAudio();
    m.turnEnd();
    expect(m.finish().latencias_ms).toEqual([]);
  });
  it("tras interrumpir a Paula mide la nueva respuesta", () => {
    const { reloj, m } = crear();
    m.paulaAudio();
    reloj.t = 100; m.clientVoice(); // el cliente la interrumpe
    m.turnEnd(); // interrupted
    m.clientWords();
    m.turnEnd(); // turnComplete del turno cortado
    reloj.t = 1000; m.paulaAudio();
    expect(m.finish().latencias_ms).toEqual([900]); // finish cierra el turno abierto
  });
});
