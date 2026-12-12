import { describe, expect, it, vi } from "vitest";
import { VoiceClient, base64ToBytes, bytesToBase64 } from "../ws.js";

describe("VoiceClient interrupted (CA-03.2)", () => {
  it("corta el reproductor de inmediato al recibir interrupted", () => {
    const client = new VoiceClient({ url: "ws://x" });
    const spy = vi.spyOn(client.player, "interrupt");
    const t0 = performance.now();
    client.handleEvent(JSON.stringify({ type: "interrupted" }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(performance.now() - t0).toBeLessThan(300);
  });
  it("decodifica audio base64 y lo encola en el reproductor", () => {
    const client = new VoiceClient({ url: "ws://x" });
    const spy = vi.spyOn(client.player, "enqueue").mockImplementation(() => {});
    const bytes = new Uint8Array([1, 0, 2, 0]);
    client.handleEvent(JSON.stringify({ type: "audio", data: bytesToBase64(bytes.buffer) }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(Array.from(new Uint8Array(base64ToBytes(bytesToBase64(bytes.buffer))))).toEqual([1, 0, 2, 0]);
  });
  it("ignora JSON inválido y reenvía otros eventos", () => {
    const onEvent = vi.fn();
    const client = new VoiceClient({ url: "ws://x", onEvent });
    client.handleEvent("no-json");
    client.handleEvent(JSON.stringify({ type: "cotizacion_actualizada" }));
    expect(onEvent).toHaveBeenCalledTimes(1);
  });
});

describe("Player scheduling (RN-03.8)", () => {
  function fakeCtx() {
    const starts: number[] = [];
    const ctx = {
      currentTime: 0,
      state: "running",
      destination: {},
      createGain: () => ({ gain: { value: 0 }, connect: () => {} }),
      createBuffer: (_c: number, len: number, rate: number) => ({
        duration: len / rate,
        copyToChannel: () => {},
      }),
      createBufferSource: () => ({
        connect: () => {},
        disconnect: () => {},
        stop: () => {},
        start: (t: number) => starts.push(t),
        onended: null,
      }),
    };
    return { ctx, starts };
  }
  it("aplica colchón inicial y encadena fragmentos sin huecos", async () => {
    const { Player, INITIAL_BUFFER_S } = await import("./player.js");
    const { ctx, starts } = fakeCtx();
    const p = new Player();
    (p as unknown as { ctx: unknown }).ctx = ctx;
    const chunk = new Int16Array(2400).buffer; // 100 ms
    p.enqueue(chunk);
    p.enqueue(chunk);
    expect(starts[0]).toBeCloseTo(INITIAL_BUFFER_S);
    expect(starts[1]).toBeCloseTo(INITIAL_BUFFER_S + 0.1);
  });
  it("re-arma el colchón tras un vaciado de la cola", async () => {
    const { Player, INITIAL_BUFFER_S } = await import("./player.js");
    const { ctx, starts } = fakeCtx();
    const p = new Player();
    (p as unknown as { ctx: unknown }).ctx = ctx;
    p.enqueue(new Int16Array(2400).buffer);
    ctx.currentTime = 5;
    p.enqueue(new Int16Array(2400).buffer);
    expect(starts[1]).toBeCloseTo(5 + INITIAL_BUFFER_S);
  });
});
