// Métricas de calidad de voz (T-2.6, producto.md): latencia y duración por conversación.
// Solo números: sin audio, sin transcripciones, sin datos personales.
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export interface VoiceMetricsRecord {
  sessionId: string;
  inicio: string; // ISO
  duracion_s: number;
  /** Latencia por turno: última transcripción del cliente -> primer audio de Paula (ms). */
  latencias_ms: number[];
}

export interface MetricsTracker {
  /** El cliente sigue hablando (llega transcripción de entrada). */
  clientSpeech(): void;
  /** Llegó audio de Paula. */
  paulaAudio(): void;
  /** Fin de turno o interrupción: se descarta la medición pendiente. */
  turnEnd(): void;
  /** Cierra la conversación y entrega el registro. */
  finish(): VoiceMetricsRecord;
}

export function createMetricsTracker(sessionId: string, now: () => number = Date.now): MetricsTracker {
  const t0 = now();
  const latencias: number[] = [];
  let ultimoHabla: number | null = null;
  return {
    clientSpeech() {
      ultimoHabla = now();
    },
    paulaAudio() {
      if (ultimoHabla === null) return; // saludo inicial u otro audio sin habla previa
      latencias.push(now() - ultimoHabla);
      ultimoHabla = null; // solo el primer audio del turno
    },
    turnEnd() {
      ultimoHabla = null;
    },
    finish() {
      return {
        sessionId,
        inicio: new Date(t0).toISOString(),
        duracion_s: Math.round((now() - t0) / 100) / 10,
        latencias_ms: latencias,
      };
    },
  };
}

/** Destino por defecto: docs/calidad-voz/metricas.jsonl (una línea JSON por conversación). */
export function fileMetricsSink(path?: string): (r: VoiceMetricsRecord) => Promise<void> {
  const destino = path ?? process.env.VOICE_METRICS_FILE ?? resolve(import.meta.dirname, "../../../../docs/calidad-voz/metricas.jsonl");
  return async (r) => {
    await mkdir(dirname(destino), { recursive: true });
    await appendFile(destino, JSON.stringify(r) + "\n", "utf8");
  };
}
