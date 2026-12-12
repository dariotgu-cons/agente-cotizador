// Modo de micrófono (RN-03.20, DEC-40): "continua" por defecto; la última elección se recuerda en el dispositivo.

export type MicMode = "presionar" | "continua";

export const DEFAULT_MIC_MODE: MicMode = "continua";

const KEY = "paula.modo_microfono";

export function parseMicMode(value: unknown): MicMode | null {
  return value === "presionar" || value === "continua" ? value : null;
}

/** Elección guardada o null (también si el almacenamiento está bloqueado). */
export function loadMicMode(): MicMode | null {
  try {
    return parseMicMode(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveMicMode(mode: MicMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* sin almacenamiento: la elección dura solo esta visita */
  }
}
