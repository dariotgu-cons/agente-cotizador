import { afterEach, describe, expect, it, vi } from "vitest";
import { MIC_DENIED_MESSAGE, MicDeniedError, startCapture } from "./capture.js";
import { VoiceClient } from "../ws.js";

function denyMic(name = "NotAllowedError") {
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error("x"), { name })) },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("micrófono denegado (RN-03.17)", () => {
  it("lanza MicDeniedError con instrucciones para habilitarlo", async () => {
    denyMic();
    const err = await startCapture(() => {}).catch((e) => e);
    expect(err).toBeInstanceOf(MicDeniedError);
    expect(err.message).toBe(MIC_DENIED_MESSAGE);
    expect(MIC_DENIED_MESSAGE).toMatch(/Habilítalo/);
  });

  it("CA-03.17: VoiceClient.start() deja la sesión abierta y avisa con micError", async () => {
    denyMic();
    const close = vi.fn();
    class FakeWS {
      static OPEN = 1;
      readyState = 1;
      binaryType = "";
      onopen: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onmessage: unknown = null;
      close = close;
      send = vi.fn();
      constructor() {
        queueMicrotask(() => this.onopen?.());
      }
    }
    vi.stubGlobal("WebSocket", FakeWS);
    const client = new VoiceClient({ url: "ws://x" });
    vi.spyOn(client.player, "init").mockResolvedValue();
    await expect(client.start()).resolves.toBeUndefined();
    expect(client.micError).toBeInstanceOf(MicDeniedError);
    expect(close).not.toHaveBeenCalled();
  });
});

describe("el micrófono no queda abierto", () => {
  function fakeMic() {
    const track = { stop: vi.fn() };
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) },
    });
    return track;
  }

  it("si addModule falla, libera el stream y el contexto", async () => {
    const track = fakeMic();
    const close = vi.fn(async () => {});
    vi.stubGlobal(
      "AudioContext",
      class {
        audioWorklet = { addModule: () => Promise.reject(new Error("sin worklet")) };
        close = close;
      },
    );
    await expect(startCapture(() => {})).rejects.toThrow("sin worklet");
    expect(track.stop).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it("si el socket se cierra durante startCapture, la captura se detiene", async () => {
    const track = fakeMic();
    let socket!: { readyState: number; onclose: (() => void) | null };
    vi.stubGlobal(
      "WebSocket",
      class {
        static OPEN = 1;
        readyState = 1;
        onopen: (() => void) | null = null;
        onclose: (() => void) | null = null;
        constructor() {
          socket = this;
          queueMicrotask(() => this.onopen?.());
        }
      },
    );
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        audioWorklet = {
          addModule: async () => {
            socket.readyState = 3;
            socket.onclose?.();
          },
        };
        createMediaStreamSource = () => ({ connect() {}, disconnect() {} });
        close = async () => {};
      },
    );
    vi.stubGlobal(
      "AudioWorkletNode",
      class {
        port = { onmessage: null };
        disconnect() {}
      },
    );
    const client = new VoiceClient({ url: "ws://x" });
    vi.spyOn(client.player, "init").mockResolvedValue();
    await client.start();
    expect(track.stop).toHaveBeenCalled();
    expect(client.press()).toBe(false);
    expect((client as unknown as { capture: unknown }).capture).toBeNull();
  });
});
