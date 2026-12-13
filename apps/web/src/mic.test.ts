import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEXTO_ASESORA, vistaMicrofono } from "./ui/model.js";
import { VoiceClient } from "./ws.js";

const captura = vi.hoisted(() => ({ onChunk: null as null | ((pcm: ArrayBuffer) => void), setEnabled: vi.fn() }));

vi.mock("./audio/capture.js", () => ({
  startCapture: vi.fn(async (onChunk: (pcm: ArrayBuffer) => void) => {
    captura.onChunk = onChunk;
    return { stop: () => {}, flush: async () => {}, setEnabled: captura.setEnabled };
  }),
}));

let sent: Array<{ type: string }> = [];
let socket: FakeWS;

class FakeWS {
  static OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: unknown = null;
  close = vi.fn();
  send = (raw: string) => sent.push(JSON.parse(raw) as { type: string });
  constructor() {
    socket = this;
    queueMicrotask(() => this.onopen?.());
  }
}

beforeEach(() => {
  sent = [];
  captura.onChunk = null;
  captura.setEnabled.mockClear();
  vi.stubGlobal("WebSocket", FakeWS);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function conectar() {
  const client = new VoiceClient({ url: "ws://x" });
  vi.spyOn(client.player, "init").mockResolvedValue();
  vi.spyOn(client.player, "close").mockResolvedValue();
  const tono = vi.spyOn(client.tones, "play").mockImplementation(() => {});
  await client.start();
  client.handleEvent(JSON.stringify({ type: "ready" }));
  return { client, tono };
}

const hablar = () => captura.onChunk!(new Int16Array([1, 2]).buffer);
const tipos = () => sent.map((m) => m.type);

describe("micrófono activo por defecto y silenciable (CA-03.14, RN-03.20, DEC-43)", () => {
  it("una sesión nueva envía audio sin tocar nada", async () => {
    const { client, tono } = await conectar();
    expect(client.muted).toBe(false);
    expect(tono).toHaveBeenCalledWith("inicio_escucha");
    hablar();
    expect(tipos()).toEqual(["audio"]);
  });

  it("silenciado no envía audio, apaga la pista y avisa al servidor", async () => {
    const { client, tono } = await conectar();
    client.setMuted(true);
    hablar();
    expect(client.muted).toBe(true);
    expect(captura.setEnabled).toHaveBeenLastCalledWith(false);
    expect(sent).toEqual([{ type: "mic", activo: false }]);
    expect(tono).toHaveBeenLastCalledWith("fin_turno");
  });

  it("otro toque lo reactiva sin volver a pedir permiso", async () => {
    const { startCapture } = await import("./audio/capture.js");
    const { client, tono } = await conectar();
    vi.mocked(startCapture).mockClear();
    client.setMuted(true);
    client.setMuted(false);
    hablar();
    expect(startCapture).not.toHaveBeenCalled();
    expect(captura.setEnabled).toHaveBeenLastCalledWith(true);
    expect(sent.slice(0, 2)).toEqual([
      { type: "mic", activo: false },
      { type: "mic", activo: true },
    ]);
    expect(tipos().at(-1)).toBe("audio");
    expect(tono).toHaveBeenLastCalledWith("inicio_escucha");
  });

  it("la sesión siguiente empieza con el micrófono activo", async () => {
    const { client } = await conectar();
    client.setMuted(true);
    client.stop();
    expect((await conectar()).client.muted).toBe(false);
  });

  it("el botón describe su estado", () => {
    expect(vistaMicrofono(false, false)).toEqual({ texto: "Micrófono activo", apagado: false });
    expect(vistaMicrofono(false, true)).toEqual({ texto: "Micrófono apagado", apagado: true });
    expect(vistaMicrofono(true, false)).toEqual({ texto: "Sin micrófono", apagado: true });
  });
});

describe("micrófono denegado: teclado y asesora funcionan (CA-03.17, CA-03.18)", () => {
  async function sinMicrofono() {
    const { startCapture } = await import("./audio/capture.js");
    vi.mocked(startCapture).mockImplementationOnce(async () => {
      throw new Error("denegado");
    });
    return conectar();
  }

  it("la sesión sigue abierta, se puede escribir, pedir asesora y oír a Paula", async () => {
    const { client } = await sinMicrofono();
    const encola = vi.spyOn(client.player, "enqueue").mockImplementation(() => {});
    expect(client.micError?.message).toBe("denegado");
    expect(client.canMute).toBe(false);
    expect(socket.close).not.toHaveBeenCalled();
    expect(client.sendTexto("20 sacos de cemento")).toBe(true);
    expect(client.sendTexto(TEXTO_ASESORA)).toBe(true);
    expect(sent).toEqual([
      { type: "texto", texto: "20 sacos de cemento" },
      { type: "texto", texto: "Quiero hablar con una asesora" },
    ]);
    client.handleEvent(JSON.stringify({ type: "audio", data: "AQA=" }));
    expect(encola).toHaveBeenCalled();
    client.stop();
  });

  it("con micrófono no hay micError", async () => {
    const { client } = await conectar();
    expect(client.micError).toBeNull();
    expect(client.canMute).toBe(true);
  });
});

describe("conversación continua ante ruido (RN-03.21)", () => {
  it("el cliente no corta a Paula por su cuenta: solo cuando el servidor manda interrupted", async () => {
    const { client } = await conectar();
    const corta = vi.spyOn(client.player, "interrupt");
    captura.onChunk!(new Int16Array(1024).fill(32000).buffer);
    expect(corta).not.toHaveBeenCalled();
  });
});

describe("señales sonoras (RN-03.22, CA-03.15)", () => {
  it("suena procesando si Paula tarda más de 1.5 s desde lo último que dijo el cliente", async () => {
    const { client, tono } = await conectar();
    vi.useFakeTimers();
    client.handleEvent(JSON.stringify({ type: "transcript", role: "user", text: "cemento" }));
    vi.advanceTimersByTime(1499);
    expect(tono).not.toHaveBeenCalledWith("procesando");
    vi.advanceTimersByTime(1);
    expect(tono).toHaveBeenCalledWith("procesando");
  });

  it("no suena procesando si Paula responde antes", async () => {
    const { client, tono } = await conectar();
    vi.spyOn(client.player, "enqueue").mockImplementation(() => {});
    vi.useFakeTimers();
    client.handleEvent(JSON.stringify({ type: "transcript", role: "user", text: "cemento" }));
    client.handleEvent(JSON.stringify({ type: "audio", data: "AQA=" }));
    vi.advanceTimersByTime(5000);
    expect(tono).not.toHaveBeenCalledWith("procesando");
  });

  it("error de conexión si el socket se cae solo", async () => {
    const { tono } = await conectar();
    socket.onclose!();
    expect(tono).toHaveBeenCalledWith("error_conexion");
  });

  it("fin de sesión al terminar, sin tono de error al cerrarse el socket", async () => {
    const { client, tono } = await conectar();
    tono.mockClear();
    client.stop();
    socket.onclose!();
    expect(tono.mock.calls.map((c) => c[0])).toEqual(["fin_sesion"]);
  });
});

describe("cierre del servidor: la despedida se oye completa (T-2.7, RN-03.6)", () => {
  it("al recibir fin suelta el micrófono y el cierre del socket no corta el audio", async () => {
    const { client, tono } = await conectar();
    const corta = vi.spyOn(client.player, "interrupt");
    tono.mockClear();
    client.handleEvent(JSON.stringify({ type: "fin", motivo: "cotizacion_finalizada" }));
    socket.onclose!();
    expect(client.canMute).toBe(false);
    expect(corta).not.toHaveBeenCalled();
    expect(tono).not.toHaveBeenCalled();
  });

  it("drain espera a que termine de sonar lo encolado", async () => {
    const { client } = await conectar();
    const suena = vi.spyOn(client.player, "playing", "get").mockReturnValue(true);
    vi.useFakeTimers();
    let listo = false;
    void client.drain().then(() => (listo = true));
    await vi.advanceTimersByTimeAsync(3000);
    expect(listo).toBe(false);
    suena.mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(listo).toBe(true);
  });

  it("drain no se queda colgado si el audio nunca se reporta como terminado", async () => {
    const { client } = await conectar();
    vi.spyOn(client.player, "playing", "get").mockReturnValue(true);
    vi.useFakeTimers();
    let listo = false;
    void client.drain().then(() => (listo = true));
    await vi.advanceTimersByTimeAsync(31_000);
    expect(listo).toBe(true);
  });
});
