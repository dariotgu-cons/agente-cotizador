import { describe, expect, it } from "vitest";
import { FRASE_ESPERA, createFraseEspera } from "./frase-espera.js";
import type { LiveConnector } from "./gemini-live.js";

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("frase de espera sintetizada (RN-03.23)", () => {
  it("se sintetiza una sola vez y luego se reusa", async () => {
    let conexiones = 0;
    let cerradas = 0;
    const connect: LiveConnector = async (_h, cb) => {
      conexiones++;
      return {
        sendAudio: () => undefined,
        sendText: () => undefined,
        endAudioStream: () => undefined,
        sendToolResponse: () => undefined,
        sendUserText: () => {
          cb.onmessage({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "AAAA" } }] } } });
          cb.onmessage({ serverContent: { turnComplete: true } });
        },
        close: () => void cerradas++,
      };
    };
    const frase = createFraseEspera(connect);
    expect(frase()).toBeNull();
    await tick();
    expect(frase()).toEqual({ audio: ["AAAA"], texto: FRASE_ESPERA });
    expect([conexiones, cerradas]).toEqual([1, 1]);
  });

  it("si falla la síntesis no rompe nada y reintenta en la siguiente", async () => {
    let conexiones = 0;
    const frase = createFraseEspera(async () => {
      conexiones++;
      throw new Error("sin red");
    });
    expect(frase()).toBeNull();
    await tick();
    expect(frase()).toBeNull();
    await tick();
    expect(conexiones).toBe(2);
  });
});
