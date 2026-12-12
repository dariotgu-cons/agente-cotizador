import type { AudioVariant } from "./variant.js";

/** Espera máxima para que conecte el loopback antes de volver a la salida directa. */
const LOOPBACK_TIMEOUT_MS = 3000;

export interface PlayerOutput {
  /** Aquí se conectan la voz de Paula y las señales. */
  readonly node: AudioNode;
  /** Resuelve cuando la ruta quedó montada (o se cayó a la directa). */
  readonly ready: Promise<void>;
  /** Nivel RMS de lo que está saliendo (solo con compuerta). */
  level(): number;
  /** Reanuda el <audio> si el celular lo pausó. */
  resume(): void;
  /** Con el micrófono ya abierto: si el <audio> sigue bloqueado, vuelve a la salida directa. */
  confirm(): Promise<void>;
  close(): void;
}

/** Rutas de salida distintas de la actual (ver variant.ts). `onFallback` avisa que no se pudo usar. */
export function createOutput(ctx: AudioContext, variant: AudioVariant, onFallback: () => void): PlayerOutput {
  const bus = ctx.createGain();
  let element: HTMLAudioElement | null = null;
  const peers: RTCPeerConnection[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let direct = variant.salida === "directa";

  let analyser: AnalyserNode | null = null;
  let samples: Float32Array<ArrayBuffer> | null = null;
  function tap(): void {
    if (!variant.compuerta) return;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    samples = new Float32Array(analyser.fftSize);
    bus.connect(analyser);
  }

  function release(): void {
    clearTimeout(timer);
    peers.splice(0).forEach((p) => p.close());
    element?.pause();
    if (element) element.srcObject = null;
    element = null;
  }

  function fallback(): void {
    if (direct) return;
    direct = true;
    release();
    bus.disconnect();
    bus.connect(ctx.destination);
    tap();
    onFallback();
  }

  const play = (): Promise<void> => element?.play() ?? Promise.resolve();

  async function loopback(el: HTMLAudioElement, stream: MediaStream): Promise<void> {
    const sender = new RTCPeerConnection();
    const receiver = new RTCPeerConnection();
    peers.push(sender, receiver);
    sender.onicecandidate = (e) => void receiver.addIceCandidate(e.candidate ?? undefined).catch(() => {});
    receiver.onicecandidate = (e) => void sender.addIceCandidate(e.candidate ?? undefined).catch(() => {});
    receiver.ontrack = (e) => {
      el.srcObject = e.streams[0] ?? new MediaStream([e.track]);
      void play().catch(() => {});
    };
    receiver.onconnectionstatechange = () => {
      if (receiver.connectionState === "connected") clearTimeout(timer);
      else if (receiver.connectionState === "failed") fallback();
    };
    timer = setTimeout(fallback, LOOPBACK_TIMEOUT_MS);
    stream.getTracks().forEach((t) => sender.addTrack(t, stream));
    await sender.setLocalDescription(await sender.createOffer());
    await receiver.setRemoteDescription(sender.localDescription!);
    await receiver.setLocalDescription(await receiver.createAnswer());
    await sender.setRemoteDescription(receiver.localDescription!);
  }

  let ready: Promise<void> = Promise.resolve();
  if (direct) {
    bus.connect(ctx.destination);
    tap();
  } else {
    let dest: MediaStreamAudioDestinationNode | null = null;
    try {
      dest = ctx.createMediaStreamDestination();
    } catch {
      fallback();
    }
    if (dest) route(dest);
  }

  function route(dest: MediaStreamAudioDestinationNode): void {
    bus.connect(dest);
    tap();
    element = document.createElement("audio");
    element.setAttribute("playsinline", "");
    element.autoplay = true;
    if (variant.salida === "elemento") {
      element.srcObject = dest.stream;
      void play().catch(() => {}); // si aún no se puede, confirm() lo decide
    } else {
      // una negociación colgada no puede frenar el arranque de la conversación
      const limit = new Promise<void>((resolve) => setTimeout(resolve, LOOPBACK_TIMEOUT_MS));
      ready = Promise.race([loopback(element, dest.stream).catch(fallback), limit]);
    }
  }

  return {
    node: bus,
    ready,
    level() {
      if (!analyser || !samples) return 0;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += v * v;
      return Math.sqrt(sum / samples.length);
    },
    resume() {
      if (element?.paused) void play().catch(() => {});
    },
    async confirm() {
      await play().catch(fallback);
    },
    close() {
      direct = true; // ya no hay a qué volver
      release();
    },
  };
}
