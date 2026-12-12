import { afterEach, describe, expect, it, vi } from "vitest";
import { createOutput } from "./output.js";
import { parseAudioVariant } from "./variant.js";

afterEach(() => vi.unstubAllGlobals());

function fakes(play: () => Promise<void>) {
  const elemento = { srcObject: null as unknown, paused: true, play: vi.fn(play), pause: vi.fn(), setAttribute: vi.fn() };
  vi.stubGlobal("document", { createElement: () => elemento });
  const destinos: unknown[] = [];
  const bus = { connect: vi.fn((n: unknown) => destinos.push(n)), disconnect: vi.fn(() => destinos.splice(0)) };
  const ctx = {
    destination: "altavoz",
    createGain: () => bus,
    createMediaStreamDestination: () => ({ stream: "salida-de-paula" }),
  };
  return { ctx: ctx as unknown as AudioContext, elemento, destinos };
}

describe("salida de Paula (RN-03.8)", () => {
  it("elemento: suena por <audio> y no directo al altavoz", () => {
    const { ctx, elemento, destinos } = fakes(async () => {});
    createOutput(ctx, parseAudioVariant("?audio=elemento"), () => {});
    expect(elemento.srcObject).toBe("salida-de-paula");
    expect(elemento.play).toHaveBeenCalled();
    expect(destinos).not.toContain("altavoz");
  });

  it("si el celular bloquea el <audio>, vuelve a la salida directa y avisa", async () => {
    const { ctx, destinos } = fakes(() => Promise.reject(new Error("NotAllowedError")));
    const aviso = vi.fn();
    const out = createOutput(ctx, parseAudioVariant("?audio=elemento"), aviso);
    await out.confirm();
    expect(destinos).toEqual(["altavoz"]);
    expect(aviso).toHaveBeenCalledTimes(1);
  });

  it("loopback sin WebRTC disponible: salida directa y aviso", async () => {
    const { ctx, destinos } = fakes(async () => {});
    vi.stubGlobal("RTCPeerConnection", undefined);
    const aviso = vi.fn();
    await createOutput(ctx, parseAudioVariant("?audio=loopback"), aviso).ready;
    expect(destinos).toEqual(["altavoz"]);
    expect(aviso).toHaveBeenCalledTimes(1);
  });
});

describe("salida sin MediaStreamDestination (RN-03.8)", () => {
  for (const variante of ["elemento", "loopback"]) {
    it(`${variante}: cae a la salida directa y avisa`, async () => {
      const { ctx, destinos } = fakes(async () => {});
      Object.assign(ctx, { createMediaStreamDestination: undefined });
      const aviso = vi.fn();
      await createOutput(ctx, parseAudioVariant(`?audio=${variante}`), aviso).ready;
      expect(destinos).toEqual(["altavoz"]);
      expect(aviso).toHaveBeenCalledTimes(1);
    });
  }
});
