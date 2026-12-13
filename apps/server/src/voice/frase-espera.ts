// Frase de espera (SPEC-03 RN-03.23, DEC-39). Se sintetiza una vez con la misma voz de Gemini Live y se reusa:
// pedírsela a la conversación en curso haría que Gemini cancele la tool que se está ejecutando.
import type { LiveConnector, LiveLink } from "./gemini-live.js";

export interface FraseEspera {
  /** Fragmentos PCM16 a 24 kHz en base64. */
  audio: string[];
  texto: string;
}

export const FRASE_ESPERA = "Un momento, lo estoy revisando.";
const TIMEOUT_MS = 10_000;

async function sintetizar(connect: LiveConnector): Promise<FraseEspera> {
  const audio: string[] = [];
  let link: LiveLink | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("tiempo agotado")), TIMEOUT_MS);
      connect(null, {
        onmessage: (m) => {
          for (const p of m.serverContent?.modelTurn?.parts ?? []) if (p.inlineData?.data) audio.push(p.inlineData.data);
          if (m.serverContent?.turnComplete) resolve();
        },
        onerror: () => reject(new Error("error de Gemini")),
        onclose: () => reject(new Error("conexión cerrada")),
      }).then((l) => {
        link = l;
        l.sendUserText(`Di exactamente: "${FRASE_ESPERA}"`);
      }, reject);
    });
  } finally {
    if (timer) clearTimeout(timer);
    (link as LiveLink | null)?.close();
  }
  if (!audio.length) throw new Error("sin audio");
  return { audio, texto: FRASE_ESPERA };
}

/** Devuelve la frase si ya está lista; si no, empieza a sintetizarla (y reintenta si antes falló). */
export function createFraseEspera(connect: LiveConnector): () => FraseEspera | null {
  let lista: FraseEspera | null = null;
  let enCurso = false;
  return () => {
    if (!lista && !enCurso) {
      enCurso = true;
      sintetizar(connect)
        .then((f) => (lista = f))
        .catch((err: unknown) => console.error(`[voz] frase de espera: ${err instanceof Error ? err.message : "error"}`))
        .finally(() => (enCurso = false));
    }
    return lista;
  };
}
