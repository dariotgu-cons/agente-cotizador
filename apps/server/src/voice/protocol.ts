import { z } from "zod";

/**
 * Protocolo /ws (T-2.1). Mensajes JSON de texto; el audio va en base64.
 * Conexión: GET /ws?token=<token de POST /session>.
 * Cliente -> servidor: audio PCM 16 kHz mono 16-bit; servidor -> cliente: PCM 24 kHz mono 16-bit.
 */
export const limitMessage = (agente: string): string => `${agente} está atendiendo a otros clientes, intenta en unos minutos`;
/** Texto con el nombre por defecto de la demo; la ruta usa `limitMessage` con el agente configurado. */
export const LIMIT_MESSAGE = limitMessage("Paula");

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
  // El cliente silenció o reactivó su micrófono (RN-03.20, RN-03.11).
  z.object({ type: z.literal("mic"), activo: z.boolean() }),
  // Mensaje escrito con "Prefiero escribir" (RN-03.24).
  z.object({ type: z.literal("texto"), texto: z.string().trim().min(1).max(2000) }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type ServerMessage =
  | { type: "ready" }
  | { type: "audio"; data: string }
  | { type: "interrupted" }
  | { type: "transcript"; role: "user" | "paula"; text: string }
  | { type: "productos_sugeridos"; productos: unknown[] }
  // `confirmar`: la pantalla muestra el resumen con "Confirmar cotización" (RN-04.18).
  | { type: "cotizacion_actualizada"; cotizacion: unknown; confirmar?: boolean }
  | { type: "pedir_correo" }
  // Correo ya guardado, dictado o escrito: la pantalla lo muestra con "Corregir" (RN-03.15).
  | { type: "correo_guardado"; correo: string }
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
