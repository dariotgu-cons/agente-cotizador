import { startCapture, type Capture } from "./audio/capture.js";
import { Player } from "./audio/player.js";

export type ServerEvent = { type: string; [key: string]: unknown };

export interface VoiceClientOptions {
  url: string; // ws(s)://.../ws?token=... (token de POST /session)
  onEvent?: (event: ServerEvent) => void;
  onClose?: () => void;
}

export function bytesToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/**
 * Cliente de voz (protocolo T-2.1): mensajes JSON de texto; audio en base64
 * (subida PCM 16 kHz, bajada PCM 24 kHz). `{type:"interrupted"}` corta la reproduccion (CA-03.2).
 */
export class VoiceClient {
  private socket: WebSocket | null = null;
  private capture: Capture | null = null;
  readonly player = new Player();

  constructor(private readonly opts: VoiceClientOptions) {}

  async start(): Promise<void> {
    await this.player.init();
    const socket = new WebSocket(this.opts.url);
    this.socket = socket;
    socket.onmessage = (e: MessageEvent<string>) => {
      if (typeof e.data === "string") this.handleEvent(e.data);
    };
    socket.onclose = () => {
      this.releaseMic();
      this.player.interrupt();
      this.opts.onClose?.();
    };
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = () => reject(new Error("No se pudo conectar con Paula."));
    });
    try {
      this.capture = await startCapture((pcm) => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "audio", data: bytesToBase64(pcm) }));
        }
      });
    } catch (err) {
      socket.onclose = null;
      socket.close();
      this.socket = null;
      this.player.interrupt();
      throw err;
    }
  }

  handleEvent(raw: string): void {
    let event: ServerEvent;
    try {
      event = JSON.parse(raw) as ServerEvent;
    } catch {
      return;
    }
    if (event.type === "interrupted") this.player.interrupt();
    else if (event.type === "audio" && typeof event.data === "string") {
      this.player.enqueue(base64ToBytes(event.data));
      return;
    }
    this.opts.onEvent?.(event);
  }

  /** Envía el correo escrito en pantalla (RN-03.15). */
  sendCorreo(correo: string): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ type: "correo", correo }));
  }

  stop(): void {
    this.releaseMic();
    this.socket?.send(JSON.stringify({ type: "end" }));
    this.socket?.close();
    void this.player.close();
  }

  private releaseMic(): void {
    this.capture?.stop();
    this.capture = null;
  }
}
