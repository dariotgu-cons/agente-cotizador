import { z } from "zod";

/**
 * Protocolo /ws (T-2.1). Mensajes JSON de texto; el audio va en base64.
 * Conexión: GET /ws?token=<token de POST /session>.
 * Cliente -> servidor: audio PCM 16 kHz mono 16-bit; servidor -> cliente: PCM 24 kHz mono 16-bit.
 */
export const LIMIT_MESSAGE = "Paula está atendiendo a otros clientes, intenta en unos minutos";

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("audio"), data: z.string().min(1) }),
  z.object({ type: z.literal("correo"), correo: z.string().min(1) }),
  z.object({ type: z.literal("end") }),
  // Diagnóstico del reproductor del navegador; solo se registra en el servidor.
  z.object({
    type: z.literal("audio_stats"),
    sample_rate: z.number().int().positive(),
    estado: z.string().max(20),
    cortes: z.number().int().nonnegative(),
    variante: z.string().max(120).optional(), // `?audio=` activo en el navegador
  }),
  // "Presionar para hablar": el cliente soltó el botón (RN-03.20).
  z.object({ type: z.literal("audio_end") }),
  // Mensaje escrito con "Prefiero escribir" (RN-03.24).
  z.object({ type: z.literal("texto"), texto: z.string().trim().min(1).max(2000) }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

/** `modo_microfono_defecto` de `configuracion` (SPEC-03, DEC-40). */
export const modoMicrofonoSchema = z.enum(["presionar", "continua"]).catch("continua");
export type ModoMicrofono = z.infer<typeof modoMicrofonoSchema>;

export type ServerMessage =
  | { type: "ready"; modo_microfono: ModoMicrofono }
  | { type: "audio"; data: string }
  | { type: "interrupted" }
  | { type: "transcript"; role: "user" | "paula"; text: string }
  | { type: "productos_sugeridos"; productos: unknown[] }
  // `confirmar`: la pantalla muestra el resumen con "Confirmar cotización" (RN-04.18).
  | { type: "cotizacion_actualizada"; cotizacion: unknown; confirmar?: boolean }
  | { type: "pedir_correo" }
  | { type: "cotizacion_finalizada"; url: string }
  | { type: "error"; message: string }
  | { type: "fin"; motivo: string };

/** Códigos de cierre del WebSocket. */
export const CLOSE_NORMAL = 1000;
export const CLOSE_BAD_MESSAGE = 4400;

/** T-2.2 implementa esta interfaz con Gemini Live. */
export interface VoiceBridge {
  onClientMessage(msg: ClientMessage): void | Promise<void>;
  close(motivo: string): void | Promise<void>;
}
export type BridgeFactory = (ctx: {
  sessionId: string;
  send: (msg: ServerMessage) => void;
  /** Cierra el WebSocket del cliente (límites de silencio y duración, RN-03.11/12). */
  close?: (motivo: string) => void;
}) => VoiceBridge;
