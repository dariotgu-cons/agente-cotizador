// Interfaz de proveedor de voz (T-6.6): SPEC-08 RN-08.13, DEC-54. Gemini Live es la única implementación.
import type { FunctionDeclaration } from "@google/genai";
import { createGeminiConnector } from "./gemini-live.js";

/** Subconjunto de los mensajes de Gemini Live que usamos. */
export interface LiveMessage {
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
  };
  toolCall?: { functionCalls?: { id?: string; name?: string; args?: Record<string, unknown> }[] };
  goAway?: { timeLeft?: string };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
}

export interface LiveCallbacks {
  onmessage: (m: LiveMessage) => void;
  onclose?: () => void;
  onerror?: (e: unknown) => void;
}

/** Conexión abierta con Gemini Live (se sustituye en pruebas). */
export interface LiveLink {
  sendAudio(base64Pcm16k: string): void;
  sendText(text: string): void;
  /** Texto escrito por el cliente, por el mismo canal en tiempo real que la voz (RN-03.24). */
  sendUserText(text: string): void;
  /** El cliente silenció el micrófono: Gemini procesa el turno sin esperar más audio (RN-03.20). */
  endAudioStream(): void;
  sendToolResponse(responses: { id?: string; name?: string; response: Record<string, unknown> }[]): void;
  close(): void;
}

export type LiveConnector = (handle: string | null, cb: LiveCallbacks) => Promise<LiveLink>;

/** Proveedor de voz: conectar, enviar audio y texto, recibir audio/transcripciones/tools, cerrar (vía `LiveLink`). */
export interface VoiceProvider {
  connect: LiveConnector;
}

export const VOICE_PROVIDERS = ["gemini"] as const;
export type VoiceProviderName = (typeof VOICE_PROVIDERS)[number];

export interface VoiceProviderOptions {
  provider?: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  declarations: FunctionDeclaration[];
  /** `agente.voz` del paquete de industria (RN-08.13). */
  voz?: string;
}

/** Elige la implementación según `VOICE_PROVIDER` (por defecto `gemini`). */
export function createVoiceProvider(o: VoiceProviderOptions): VoiceProvider {
  const name = o.provider ?? "gemini";
  if (name === "gemini") {
    return { connect: createGeminiConnector(o) };
  }
  throw new Error(`VOICE_PROVIDER desconocido: ${name}. Valores válidos: ${VOICE_PROVIDERS.join(", ")}.`);
}
