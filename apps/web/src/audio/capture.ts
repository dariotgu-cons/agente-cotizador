import { EchoGate } from "./gate.js";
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
  /** Silencia o reactiva la pista sin soltarla, para no volver a pedir permiso (RN-03.20). */
  setEnabled(enabled: boolean): void;
  /** Entrega por onChunk lo que aún no se ha enviado; resuelve cuando ya salió. */
  flush(): Promise<void>;
}

/** Tope de espera de flush() si el worklet no contesta (p. ej. contexto suspendido). */
const FLUSH_TIMEOUT_MS = 200;

/** Captura el micrófono y entrega PCM16 mono 16 kHz (RN-03.17 si se deniega). */
export async function startCapture(
  onChunk: (pcm: ArrayBuffer) => void,
  workletUrl = "/pcm-worklet.js",
  /** Variante `compuerta`: nivel de salida de Paula, o `null` si no hay que filtrar. */
  outputLevel?: () => number | null,
): Promise<Capture> {
  // Diagnóstico: `?eco=0` apaga la cancelación de eco para comparar en el celular. Por defecto, encendida:
  // sin ella, en altavoz Paula puede oírse e interrumpirse (RN-03.8).
  const eco = new URLSearchParams(globalThis.location?.search ?? "").get("eco") !== "0";
  // con la compuerta, el filtro lo hace gate.ts y no el navegador
  const audio = outputLevel
    ? { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    : { channelCount: 1, echoCancellation: eco, noiseSuppression: true, autoGainControl: true };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio });
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
      throw new MicDeniedError();
    }
    throw err;
  }

  const ctx = new AudioContext();
  try {
    await ctx.audioWorklet.addModule(workletUrl);
    // sin await: un resume() que no contesta no puede frenar el arranque de la sesión
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop()); // sin esto el micrófono queda abierto
    void ctx.close();
    throw err;
  }
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "pcm-capture", { numberOfOutputs: 0 });
  const pending: Array<() => void> = [];
  const gate = outputLevel ? new EchoGate() : null;
  node.port.onmessage = (e: MessageEvent<ArrayBuffer | "flushed">) => {
    if (typeof e.data === "string") {
      pending.shift()?.();
      return;
    }
    const chunk = new Float32Array(e.data);
    const chunks = gate ? gate.process(chunk, (chunk.length / ctx.sampleRate) * 1000, outputLevel!()) : [chunk];
    for (const c of chunks) onChunk(toCapturePcm16(c, ctx.sampleRate).buffer as ArrayBuffer);
  };
  source.connect(node);

  return {
    setEnabled(enabled) {
      stream.getAudioTracks().forEach((t) => (t.enabled = enabled));
    },
    flush() {
      return new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(done, FLUSH_TIMEOUT_MS);
        pending.push(done);
        node.port.postMessage("flush");
      });
    },
    stop() {
      pending.splice(0).forEach((done) => done());
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}
