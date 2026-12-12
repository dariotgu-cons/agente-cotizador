import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceClient } from "../ws.js";
import { loadMicMode, saveMicMode } from "./mic-mode.js";

const captura = vi.hoisted(() => ({ onChunk: null as null | ((pcm: ArrayBuffer) => void) }));

vi.mock("./capture.js", () => ({
  startCapture: vi.fn(async (onChunk: (pcm: ArrayBuffer) => void) => {
    captura.onChunk = onChunk;
    return { stop: () => {}, flush: async () => {} };
  }),
}));

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  } as unknown as Storage;
}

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
  vi.stubGlobal("WebSocket", FakeWS);
  vi.stubGlobal("localStorage", fakeStorage());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function conectar(ready: Record<string, unknown> = {}) {
  const client = new VoiceClient({ url: "ws://x" });
  vi.spyOn(client.player, "init").mockResolvedValue();
  vi.spyOn(client.player, "close").mockResolvedValue();
  const tono = vi.spyOn(client.tones, "play").mockImplementation(() => {});
  await client.start();
  client.handleEvent(JSON.stringify({ type: "ready", ...ready }));
  return { client, tono };
}

const hablar = () => captura.onChunk!(new Int16Array([1, 2]).buffer);
const tipos = () => sent.map((m) => m.type);

describe("modo por defecto (CA-03.14, RN-03.20, DEC-40)", () => {
  it("una sesión nueva empieza en conversación continua y envía audio sin botón", async () => {
    const { client, tono } = await conectar();
    expect(client.mode).toBe("continua");
    expect(tono).toHaveBeenCalledWith("inicio_escucha");
    hablar();
    expect(tipos()).toEqual(["audio"]);
    expect(loadMicMode()).toBeNull();
  });

  it("elegir presionar para hablar se recuerda aunque el servidor mande continua", async () => {
    const { client } = await conectar();
    client.setMode("presionar");
    expect(loadMicMode()).toBe("presionar");
    const otro = await conectar({ modo_microfono: "continua" });
    expect(otro.client.mode).toBe("presionar");
  });

  it("quien ya había elegido continua la conserva aunque el servidor mande presionar", async () => {
    saveMicMode("continua");
    const { client } = await conectar({ modo_microfono: "presionar" });
    expect(client.mode).toBe("continua");
  });
});

describe("presionar para hablar (CA-03.14, RN-03.20)", () => {
  beforeEach(() => saveMicMode("presionar"));

  it("no envía audio sin el botón", async () => {
    await conectar();
    hablar();
    expect(sent).toEqual([]);
  });

  it("solo escucha mientras está presionado y al soltar envía audio_end", async () => {
    const { client } = await conectar();
    client.press();
    hablar();
    await client.release();
    hablar();
    expect(tipos()).toEqual(["audio", "audio_end"]);
  });

  it("el último fragmento pendiente sale antes de audio_end", async () => {
    const { startCapture } = await import("./capture.js");
    vi.mocked(startCapture).mockImplementationOnce(async (onChunk) => ({
      stop: () => {},
      flush: async () => onChunk(new Int16Array([3]).buffer),
    }));
    const { client } = await conectar();
    client.press();
    await client.release();
    expect(tipos()).toEqual(["audio", "audio_end"]);
  });

  it("activar conversación continua abre el micrófono y se recuerda al volver", async () => {
    const { client } = await conectar();
    client.setMode("continua");
    hablar();
    expect(tipos()).toEqual(["audio"]);
    expect(loadMicMode()).toBe("continua");
  });

  it("volver a presionar cierra el turno abierto y deja de enviar", async () => {
    const { client } = await conectar();
    client.setMode("continua");
    client.setMode("presionar");
    hablar();
    expect(tipos()).toEqual(["audio_end"]);
  });

  it("sin elección guardada usa el modo que manda ready", async () => {
    localStorage.setItem("paula.modo_microfono", "");
    const { client } = await conectar({ modo_microfono: "presionar" });
    expect(client.mode).toBe("presionar");
  });

  it("presionar corta a Paula y descarta su audio mientras el botón sigue presionado (RN-03.8)", async () => {
    const { client } = await conectar();
    const corta = vi.spyOn(client.player, "interrupt");
    const encola = vi.spyOn(client.player, "enqueue").mockImplementation(() => {});
    client.press();
    expect(corta).toHaveBeenCalled();
    client.handleEvent(JSON.stringify({ type: "audio", data: "AQA=" }));
    expect(encola).not.toHaveBeenCalled();
    await client.release();
    client.handleEvent(JSON.stringify({ type: "audio", data: "AQA=" }));
    expect(encola).toHaveBeenCalledTimes(1);
  });

  it("tolera un almacenamiento bloqueado", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    });
    expect(() => saveMicMode("continua")).not.toThrow();
    expect(loadMicMode()).toBeNull();
  });
});

describe("micrófono denegado: conversación por texto (CA-03.17, RN-03.17, RN-03.24)", () => {
  async function sinMicrofono(error: Error) {
    const { startCapture } = await import("./capture.js");
    vi.mocked(startCapture).mockImplementationOnce(async () => {
      throw error;
    });
    return conectar();
  }

  it("la sesión sigue abierta y se puede escribir y oír a Paula", async () => {
    const { client } = await sinMicrofono(new Error("denegado"));
    const encola = vi.spyOn(client.player, "enqueue").mockImplementation(() => {});
    expect(client.micError?.message).toBe("denegado");
    expect(socket.close).not.toHaveBeenCalled();
    expect(client.ready).toBe(true);
    expect(client.sendTexto("20 sacos de cemento")).toBe(true);
    expect(sent).toEqual([{ type: "texto", texto: "20 sacos de cemento" }]);
    client.handleEvent(JSON.stringify({ type: "audio", data: "AQA=" }));
    expect(encola).toHaveBeenCalled();
    client.stop();
  });

  it("con micrófono no hay micError", async () => {
    const { client } = await conectar();
    expect(client.micError).toBeNull();
  });
});

describe("conversación continua ante ruido (RN-03.21)", () => {
  it("el cliente no corta a Paula por su cuenta: solo cuando el servidor manda interrupted", async () => {
    const { client } = await conectar({ modo_microfono: "continua" });
    const corta = vi.spyOn(client.player, "interrupt");
    captura.onChunk!(new Int16Array(1024).fill(32000).buffer);
    expect(corta).not.toHaveBeenCalled();
  });
});

describe("señales sonoras (RN-03.22, CA-03.15)", () => {
  beforeEach(() => saveMicMode("presionar"));

  it("inicio de escucha al presionar y fin de turno al soltar", async () => {
    const { client, tono } = await conectar();
    client.press();
    await client.release();
    expect(tono.mock.calls.map((c) => c[0])).toEqual(["inicio_escucha", "fin_turno"]);
  });

  it("suena procesando si Paula tarda más de 1.5 s", async () => {
    const { client, tono } = await conectar();
    vi.useFakeTimers();
    client.press();
    await client.release();
    vi.advanceTimersByTime(1499);
    expect(tono).not.toHaveBeenCalledWith("procesando");
    vi.advanceTimersByTime(1);
    expect(tono).toHaveBeenCalledWith("procesando");
  });

  it("no suena procesando si Paula responde antes", async () => {
    const { client, tono } = await conectar();
    vi.spyOn(client.player, "enqueue").mockImplementation(() => {});
    vi.useFakeTimers();
    client.press();
    await client.release();
    client.handleEvent(JSON.stringify({ type: "audio", data: "AQA=" }));
    vi.advanceTimersByTime(5000);
    expect(tono).not.toHaveBeenCalledWith("procesando");
  });

  it("en continua cuenta desde la última transcripción del cliente", async () => {
    saveMicMode("continua");
    const { client, tono } = await conectar();
    vi.useFakeTimers();
    client.handleEvent(JSON.stringify({ type: "transcript", role: "user", text: "cemento" }));
    vi.advanceTimersByTime(1501);
    expect(tono).toHaveBeenCalledWith("procesando");
  });

  it("error de conexión si el socket se cae solo", async () => {
    const { tono } = await conectar();
    socket.onclose!();
    expect(tono).toHaveBeenCalledWith("error_conexion");
  });

  it("fin de sesión al terminar, sin tono de error al cerrarse el socket", async () => {
    const { client, tono } = await conectar();
    client.stop();
    socket.onclose!();
    expect(tono.mock.calls.map((c) => c[0])).toEqual(["fin_sesion"]);
  });
});
