import { afterEach, describe, expect, it, vi } from "vitest";
import { VoiceClient } from "../ws.js";
import { parseAudioVariant } from "./variant.js";

afterEach(() => vi.unstubAllGlobals());

describe("variante de audio por ?audio= (RN-03.8)", () => {
  it("sin parámetro o con un valor desconocido sale por loopback", () => {
    for (const q of ["", "?eco=0", "?audio=", "?audio=otra"]) {
      expect(parseAudioVariant(q)).toEqual({ sesion: false, salida: "loopback", compuerta: false, nombre: "loopback" });
    }
  });

  it("?audio=actual vuelve a la salida directa", () => {
    expect(parseAudioVariant("?audio=actual")).toEqual({
      sesion: false,
      salida: "directa",
      compuerta: false,
      nombre: "actual",
    });
  });

  it("combina variantes separadas por + (que la URL entrega como espacio) o coma", () => {
    expect(parseAudioVariant("?audio=sesion+compuerta")).toMatchObject({
      sesion: true,
      compuerta: true,
      nombre: "sesion+compuerta",
    });
    expect(parseAudioVariant("?audio=elemento,loopback")).toMatchObject({ salida: "loopback", nombre: "loopback" });
  });

  it("sesion: pide play-and-record antes de abrir el audio", async () => {
    const audioSession = { type: "auto" };
    vi.stubGlobal("navigator", { audioSession, mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new Error("x")) } });
    vi.stubGlobal("location", { search: "?audio=sesion" });
    vi.stubGlobal(
      "WebSocket",
      class {
        onopen: (() => void) | null = null;
        constructor() {
          queueMicrotask(() => this.onopen?.());
        }
      },
    );
    const client = new VoiceClient({ url: "ws://x" });
    let tipoAlIniciar = "";
    vi.spyOn(client.player, "init").mockImplementation(async () => {
      tipoAlIniciar = audioSession.type;
    });
    await client.start();
    expect(tipoAlIniciar).toBe("play-and-record");
  });
});
