import { createOutput, type PlayerOutput } from "./output.js";
import { pcm16ToFloat } from "./pcm.js";
import { parseAudioVariant, type AudioVariant } from "./variant.js";

export interface PlayerStats {
  sample_rate: number;
  estado: string;
  /** Veces que la red no alcanzó a mitad de frase. */
  cortes: number;
}

/**
 * Reproduce PCM16 mono 24 kHz en una cola continua (public/player-worklet.js); `interrupt()` corta
 * al instante (RN-03.8). El contexto usa la tasa nativa del dispositivo: el worklet remuestrea.
 */
export class Player {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private sent = 0;
  private played = 0;
  private output: PlayerOutput | null = null;
  onStats?: (stats: PlayerStats) => void;
  /** La salida pedida por `?audio=` no se pudo usar y Paula suena directo. */
  onFallback?: () => void;

  constructor(private readonly variant: AudioVariant = parseAudioVariant("")) {}

  /** Debe llamarse desde un gesto del usuario (requisito de iOS Safari). */
  async init(workletUrl = "/player-worklet.js"): Promise<void> {
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    // Sin await: fuera de un gesto, resume() puede no contestar nunca y dejaría la sesión sin abrir.
    if (ctx.state !== "running") void ctx.resume().catch(() => {}); // antes de cualquier await
    // la actual conecta directo al altavoz; las variantes pasan por output.ts (antes de cualquier await)
    if (!this.output && (this.variant.salida !== "directa" || this.variant.compuerta)) {
      this.output = createOutput(ctx, this.variant, () => this.onFallback?.());
    }
    if (!this.node) {
      await ctx.audioWorklet.addModule(workletUrl);
      const node = new AudioWorkletNode(ctx, "pcm-player", { numberOfInputs: 0, outputChannelCount: [1] });
      node.connect(this.output?.node ?? ctx.destination);
      this.attach(node);
    }
    await this.output?.ready;
  }

  private attach(node: AudioWorkletNode): void {
    this.node = node;
    node.port.onmessage = (e: MessageEvent<{ seq: number; cortes: number }>) => {
      this.played = Math.max(this.played, e.data.seq);
      if (this.ctx) this.onStats?.({ sample_rate: this.ctx.sampleRate, estado: this.ctx.state, cortes: e.data.cortes });
    };
  }

  /** Contexto de reproducción, compartido con las señales sonoras (RN-03.22). */
  get context(): AudioContext | null {
    return this.ctx;
  }

  get destination(): AudioNode | null {
    return this.output?.node ?? null;
  }

  /** Nivel de lo que está sonando, para la compuerta de eco. */
  outputLevel(): number {
    return this.output?.level() ?? 0;
  }

  async confirmOutput(): Promise<void> {
    await this.output?.confirm();
  }

  get playing(): boolean {
    return this.sent > this.played;
  }

  enqueue(pcm: ArrayBuffer): void {
    const ctx = this.ctx;
    if (!ctx || !this.node || pcm.byteLength < 2) return;
    // iOS puede dejar el contexto "suspended" o "interrupted" (llamada, cambio de app, bloqueo)
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
    this.output?.resume();
    const samples = pcm16ToFloat(new Int16Array(pcm, 0, Math.floor(pcm.byteLength / 2)));
    this.node.port.postMessage({ type: "audio", samples, seq: ++this.sent }, [samples.buffer as ArrayBuffer]);
  }

  /** Vacía la cola del worklet. */
  interrupt(): void {
    this.played = this.sent;
    this.node?.port.postMessage({ type: "flush", seq: this.sent });
  }

  async close(): Promise<void> {
    this.interrupt();
    this.node?.disconnect();
    this.node = null;
    this.output?.close();
    this.output = null;
    await this.ctx?.close();
    this.ctx = null;
  }
}
