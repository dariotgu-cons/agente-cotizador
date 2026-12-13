// Métricas de calidad de voz (T-2.6, producto.md): latencia y duración por conversación.
// Solo números: sin audio, sin transcripciones, sin datos personales.
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export interface VoiceMetricsRecord {
  sessionId: string;
  inicio: string; // ISO
  duracion_s: number;
  /** Latencia por turno: último audio con voz del cliente -> primer audio de Paula (ms). */
  latencias_ms: number[];
}

export interface MetricsTracker {
  /** Fragmento del micrófono con energía de voz: marca el fin real de lo que dice el cliente. */
  clientVoice(): void;
  /** Llegó transcripción de entrada: la voz eran palabras y no ruido (RN-03.21). Puede llegar tarde. */
  clientWords(): void;
  /** Llegó audio de Paula. En el primero del turno devuelve la latencia desde la voz; si no, null. */
  paulaAudio(): number | null;
  /** Fin de turno o interrupción: confirma la medición si hubo palabras. */
  turnEnd(): void;
  /** Paula va a responder a un texto o aviso del sistema: la voz previa no sirve de referencia. */
  discard(): void;
  /** Cierra la conversación y entrega el registro. */
  finish(): VoiceMetricsRecord;
}

export function createMetricsTracker(sessionId: string, now: () => number = Date.now): MetricsTracker {
  const t0 = now();
  const latencias: number[] = [];
  let finVoz: number | null = null;
  let candidata: number | null = null;
  let hayPalabras = false;
  let turnoPaula = false;
  const turnEnd = () => {
    if (!turnoPaula) return;
    if (candidata !== null && hayPalabras) latencias.push(candidata);
    candidata = null;
    hayPalabras = false;
    turnoPaula = false;
  };
  return {
    clientVoice() {
      finVoz = now();
    },
    clientWords() {
      hayPalabras = true;
    },
    paulaAudio() {
      if (turnoPaula) return null; // solo el primer audio del turno: después puede haber eco
      turnoPaula = true;
      candidata = finVoz === null ? null : now() - finVoz; // sin voz previa: saludo
      finVoz = null;
      return candidata;
    },
    turnEnd,
    discard() {
      finVoz = null;
      hayPalabras = false;
    },
    finish() {
      turnEnd();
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
