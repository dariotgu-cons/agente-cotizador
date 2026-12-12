import { PLAYBACK_SAMPLE_RATE, pcm16ToFloat } from "./pcm.js";

/** Reproduce PCM16 mono 24 kHz en cola continua; `interrupt()` corta al instante (RN-03.8). */
export class Player {
  private ctx: AudioContext | null = null;
  private nextTime = 0;
  private sources = new Set<AudioBufferSourceNode>();

  /** Debe llamarse desde un gesto del usuario (requisito de iOS Safari). */
  async init(): Promise<void> {
    if (!this.ctx) this.ctx = new AudioContext({ sampleRate: PLAYBACK_SAMPLE_RATE });
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  get playing(): boolean {
    return this.sources.size > 0;
  }

  enqueue(pcm: ArrayBuffer): void {
    const ctx = this.ctx;
    if (!ctx || pcm.byteLength < 2) return;
    const samples = pcm16ToFloat(new Int16Array(pcm, 0, Math.floor(pcm.byteLength / 2)));
    const buffer = ctx.createBuffer(1, samples.length, PLAYBACK_SAMPLE_RATE);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime + 0.02, this.nextTime);
    src.start(startAt);
    this.nextTime = startAt + buffer.duration;
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
  }

  /** Detiene todo lo encolado y reinicia la línea de tiempo. */
  interrupt(): void {
    for (const src of this.sources) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        /* ya detenido */
      }
      src.disconnect();
    }
    this.sources.clear();
    this.nextTime = 0;
  }

  async close(): Promise<void> {
    this.interrupt();
    await this.ctx?.close();
    this.ctx = null;
  }
}
