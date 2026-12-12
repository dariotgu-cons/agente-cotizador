import { toCapturePcm16 } from "./pcm.js";

export const MIC_DENIED_MESSAGE =
  "No pude acceder al micrófono. Habilítalo en los ajustes de tu navegador (en el candado o en Ajustes del sitio) y vuelve a intentar.";

export class MicDeniedError extends Error {
  constructor() {
    super(MIC_DENIED_MESSAGE);
    this.name = "MicDeniedError";
  }
}

export interface Capture {
  stop(): void;
}

/** Captura el micrófono y entrega PCM16 mono 16 kHz (RN-03.17 si se deniega). */
export async function startCapture(
  onChunk: (pcm: ArrayBuffer) => void,
  workletUrl = "/pcm-worklet.js",
): Promise<Capture> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
      throw new MicDeniedError();
    }
    throw err;
  }

  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule(workletUrl);
  if (ctx.state === "suspended") await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "pcm-capture", { numberOfOutputs: 0 });
  node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
    const pcm = toCapturePcm16(new Float32Array(e.data), ctx.sampleRate);
    onChunk(pcm.buffer as ArrayBuffer);
  };
  source.connect(node);

  return {
    stop() {
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}
