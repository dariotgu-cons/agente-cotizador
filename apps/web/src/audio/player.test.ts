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

describe("Player (RN-03.8)", () => {
  async function crear(state = "running") {
    const { Player } = await import("./player.js");
    const enviados: { type: string; seq: number; samples?: Float32Array }[] = [];
    const resume = vi.fn(async () => {});
    const port = {
      onmessage: null as null | ((e: { data: unknown }) => void),
      postMessage: (m: (typeof enviados)[number]) => enviados.push(m),
    };
    const p = new Player();
    Object.assign(p, { ctx: { state, sampleRate: 48000, resume } });
    (p as unknown as { attach(n: unknown): void }).attach({ port });
    const idle = (seq: number, cortes = 0) => port.onmessage!({ data: { type: "idle", seq, cortes } });
    return { p, enviados, resume, idle };
  }

  it("envía el PCM al worklet y sigue sonando hasta que este confirma el último fragmento", async () => {
    const { p, enviados, idle } = await crear();
    p.enqueue(new Int16Array([16384, -16384]).buffer);
    p.enqueue(new Int16Array(10).buffer);
    expect(Array.from(enviados[0]!.samples!)).toEqual([0.5, -0.5]);
    idle(1);
    expect(p.playing).toBe(true);
    idle(2);
    expect(p.playing).toBe(false);
  });

  it("interrupt() vacía la cola del worklet de inmediato (CA-03.2)", async () => {
    const { p, enviados } = await crear();
    p.enqueue(new Int16Array(10).buffer);
    p.interrupt();
    expect(enviados.at(-1)!.type).toBe("flush");
    expect(p.playing).toBe(false);
  });

  it("reanuda el contexto si el celular lo suspendió", async () => {
    const { p, resume } = await crear("interrupted");
    p.enqueue(new Int16Array(10).buffer);
    expect(resume).toHaveBeenCalled();
  });

  it("informa frecuencia, estado y cortes para el diagnóstico", async () => {
    const { p, idle } = await crear();
    const onStats = vi.fn();
    p.onStats = onStats;
    p.enqueue(new Int16Array(10).buffer);
    idle(1, 2);
    expect(onStats).toHaveBeenCalledWith({ sample_rate: 48000, estado: "running", cortes: 2 });
  });
});
