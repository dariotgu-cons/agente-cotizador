// Señales sonoras cortas y de volumen bajo (RN-03.22, DEC-39). Acompañan al texto en pantalla, no lo reemplazan.

export type Tone = "inicio_escucha" | "fin_turno" | "procesando" | "error_conexion" | "fin_sesion";

export const TONE_VOLUME = 0.08;
/** Duración máxima de una señal; el contexto de audio no debe cerrarse antes. */
export const TONE_TAIL_MS = 600;

const NOTA_S = 0.09;

/** Frecuencias (Hz) de cada señal, en orden. */
const NOTAS: Record<Tone, readonly number[]> = {
  inicio_escucha: [660, 880],
  fin_turno: [880, 660],
  procesando: [520, 520],
  error_conexion: [330, 220, 220],
  fin_sesion: [660, 520, 390],
};

export class Tones {
  /** Usa el contexto del reproductor, ya desbloqueado por un gesto del usuario (iOS). */
  constructor(
    private readonly context: () => AudioContext | null,
    private readonly destination: () => AudioNode | null = () => null, // por donde suene Paula (?audio=)
  ) {}

  play(tone: Tone): void {
    const ctx = this.context();
    if (!ctx) return;
    NOTAS[tone].forEach((freq, i) => {
      const start = ctx.currentTime + i * (NOTA_S + 0.04);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      // rampas cortas para evitar chasquidos
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(TONE_VOLUME, start + 0.01);
      gain.gain.linearRampToValueAtTime(0, start + NOTA_S);
      osc.connect(gain);
      gain.connect(this.destination() ?? ctx.destination);
      osc.start(start);
      osc.stop(start + NOTA_S);
    });
  }
}
