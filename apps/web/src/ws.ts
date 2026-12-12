import { startCapture, type Capture } from "./audio/capture.js";
import { Player } from "./audio/player.js";

export type ServerEvent = { type: string; [key: string]: unknown };

export interface VoiceClientOptions {
  url: string; // ws(s)://.../ws?token=...
  onEvent?: (event: ServerEvent) => void;
  onClose?: () => void;
}

/**
 * Cliente de voz: audio PCM16 en frames binarios (16 kHz subida, 24 kHz bajada);
 * eventos en JSON de texto. `{type:"interrupted"}` corta la reproducción (CA-03.2).
 */
export class VoiceClient {
  private socket: WebSocket | null = null;
  private capture: Capture | null = null;
  readonly player = new Player();

  constructor(private readonly opts: VoiceClientOptions) {}

  async start(): Promise<void> {
    await this.player.init();
    const socket = new WebSocket(this.opts.url);
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    socket.onmessage = (e: MessageEvent<ArrayBuffer | string>) => {
      if (typeof e.data === "string") this.handleEvent(e.data);
      else this.player.enqueue(e.data);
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
    this.capture = await startCapture((pcm) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(pcm);
    });
  }

  handleEvent(raw: string): void {
    let event: ServerEvent;
    try {
      event = JSON.parse(raw) as ServerEvent;
    } catch {
      return;
    }
    if (event.type === "interrupted") this.player.interrupt();
    this.opts.onEvent?.(event);
  }

  stop(): void {
    this.releaseMic();
    this.socket?.close();
    void this.player.close();
  }

  private releaseMic(): void {
    this.capture?.stop();
    this.capture = null;
  }
}
