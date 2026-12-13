// T-2.4: el micrófono se pide antes de abrir la sesión (Paula no saluda antes del permiso) y la conexión
// nunca se queda colgada sin abrir /ws (RN-03.4, CA-03.1, CA-03.17).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Player } from "./audio/player.js";
import { parseAudioVariant } from "./audio/variant.js";
import { CONNECT_TIMEOUT_MS, VoiceClient } from "./ws.js";

const mic = vi.hoisted(() => ({ startCapture: vi.fn(), stop: vi.fn() }));
vi.mock("./audio/capture.js", () => ({ startCapture: mic.startCapture }));

const captura = () => ({ stop: mic.stop, flush: async () => {}, setEnabled: () => {} });

let sockets: FakeWS[] = [];
let abre = true;

class FakeWS {
  static OPEN = 1;
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: unknown = null;
  close = vi.fn();
  send = vi.fn(() => {
    if (this.readyState !== 1) throw new Error("InvalidStateError");
  });
  constructor(readonly url: string) {
    sockets.push(this);
    if (abre)
      queueMicrotask(() => {
        this.readyState = 1;
        this.onopen?.();
      });
  }
}

beforeEach(() => {
  sockets = [];
  abre = true;
  mic.stop.mockClear();
  mic.startCapture.mockReset().mockImplementation(async () => captura());
  vi.stubGlobal("WebSocket", FakeWS);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function crear() {
  const client = new VoiceClient({ url: "ws://x" });
  const init = vi.spyOn(client.player, "init").mockResolvedValue();
  vi.spyOn(client.player, "close").mockResolvedValue();
  vi.spyOn(client.tones, "play").mockImplementation(() => {});
  return { client, init };
}

/** getUserMedia sin contestar: el cliente aún no toca "Permitir". */
function permisoPendiente() {
  let conceder!: () => void;
  mic.startCapture.mockImplementation(() => new Promise((r) => (conceder = () => r(captura()))));
  return () => conceder();
}
const asentar = () => new Promise((r) => setTimeout(r, 0));

describe("el micrófono se pide antes del saludo (CA-03.1)", () => {
  it("la sesión no se abre hasta que el cliente responde al permiso", async () => {
    const conceder = permisoPendiente();
    const { client } = crear();
    const listo = client.start();
    await asentar();
    expect(sockets).toHaveLength(0);
    conceder();
    await listo;
    expect(sockets).toHaveLength(1);
    client.stop();
  });

  it("audio y permiso se piden dentro del mismo toque, sin esperas previas", () => {
    permisoPendiente();
    const { client, init } = crear();
    void client.prepare();
    expect(init).toHaveBeenCalled();
    expect(mic.startCapture).toHaveBeenCalled();
  });

  it("preparar y conectar piden el permiso una sola vez", async () => {
    const { client } = crear();
    await client.prepare();
    await client.start("ws://y");
    expect(mic.startCapture).toHaveBeenCalledTimes(1);
    expect(sockets[0]!.url).toBe("ws://y");
    client.stop();
  });

  it("descartar libera el micrófono sin abrir sesión", async () => {
    const { client } = crear();
    await client.prepare();
    client.discard();
    expect(mic.stop).toHaveBeenCalled();
    expect(sockets).toHaveLength(0);
  });

  it("si se termina mientras se pide el permiso, el micrófono no queda abierto ni se conecta", async () => {
    const conceder = permisoPendiente();
    const { client } = crear();
    const listo = client.start();
    client.stop();
    conceder();
    await listo;
    expect(mic.stop).toHaveBeenCalled();
    expect(sockets).toHaveLength(0);
  });
});

describe("la conexión no se queda colgada", () => {
  it("un resume() que nunca contesta (iOS fuera del gesto) no frena el reproductor", async () => {
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "suspended";
        destination = {};
        audioWorklet = { addModule: async () => {} };
        resume = () => new Promise<void>(() => {});
      },
    );
    vi.stubGlobal(
      "AudioWorkletNode",
      class {
        port = { onmessage: null, postMessage: () => {} };
        connect() {}
      },
    );
    await new Player(parseAudioVariant("?audio=actual")).init();
  });

  it("si /ws no abre a tiempo, falla con aviso y suelta el micrófono", async () => {
    abre = false;
    vi.useFakeTimers();
    const { client } = crear();
    const listo = expect(client.start()).rejects.toThrow("No se pudo conectar con Paula.");
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS);
    await listo;
    expect(sockets[0]!.close).toHaveBeenCalled();
    expect(mic.stop).toHaveBeenCalled();
  });

  it("Terminar con el socket aún conectando no lanza", async () => {
    abre = false;
    const { client } = crear();
    void client.start().catch(() => {});
    await asentar();
    expect(() => client.stop()).not.toThrow();
    expect(sockets[0]!.close).toHaveBeenCalled();
  });
});
