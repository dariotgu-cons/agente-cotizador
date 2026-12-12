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
