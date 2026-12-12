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
