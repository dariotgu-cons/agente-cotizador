import { startCapture, type Capture } from "./audio/capture.js";
import { DEFAULT_MIC_MODE, loadMicMode, parseMicMode, saveMicMode, type MicMode } from "./audio/mic-mode.js";
import { Player } from "./audio/player.js";
import { TONE_TAIL_MS, Tones } from "./audio/tones.js";
import { parseAudioVariant, setAudioSession, showVariantLabel } from "./audio/variant.js";

/** Espera sin respuesta de Paula antes del tono de "procesando" (RN-03.22). */
export const PROCESSING_DELAY_MS = 1500;
/** Mismo límite que valida el servidor en `{type:"texto"}`. */
export const MAX_TEXTO = 2000;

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
 * En modo "presionar" solo se envía audio con el botón presionado y al soltarlo se manda
 * `{type:"audio_end"}` (RN-03.20). En "continua" el cliente nunca corta a Paula por su cuenta (RN-03.21).
 */
export class VoiceClient {
  private socket: WebSocket | null = null;
  private capture: Capture | null = null;
  private readonly variant = parseAudioVariant(globalThis.location?.search ?? "");
  private readonly variantNotes: string[] = [];
  readonly player = new Player(this.variant);
  readonly tones = new Tones(
    () => this.player.context,
    () => this.player.destination,
  );

  private choice: MicMode | null = loadMicMode();
  private micMode: MicMode = this.choice ?? DEFAULT_MIC_MODE;
  private captureError: Error | null = null;
  private isReady = false;
  private isPressed = false;
  private draining = 0; // soltado, pero aún saliendo el último fragmento
  private stopped = false;
  private processingTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly opts: VoiceClientOptions) {
    this.player.onStats = (stats) => this.send({ type: "audio_stats", ...stats, variante: this.variantName });
    this.player.onFallback = () => this.noteVariant(`${this.variant.salida} no disponible`);
  }

  /** Variante de audio activa, con lo que el navegador no dejó usar. */
  get variantName(): string {
    const notas = this.variantNotes.length ? ` (${this.variantNotes.join(", ")})` : "";
    return this.variant.nombre + notas;
  }

  private noteVariant(nota: string): void {
    this.variantNotes.push(nota);
    showVariantLabel(this.variantName);
  }

  get mode(): MicMode {
    return this.micMode;
  }

  get ready(): boolean {
    return this.isReady;
  }

  /** Por qué no hay micrófono; la conversación sigue por texto (RN-03.17, RN-03.24). */
  get micError(): Error | null {
    return this.captureError;
  }

  get pressed(): boolean {
    return this.isPressed;
  }

  /** Cambia el modo de micrófono y recuerda la elección (RN-03.20, CA-03.14). */
  setMode(mode: MicMode): void {
    this.choice = mode;
    saveMicMode(mode);
    if (mode === this.micMode) return;
    this.micMode = mode;
    this.isPressed = false;
    if (!this.isReady) return;
    if (mode === "continua") this.tones.play("inicio_escucha");
    else this.send({ type: "audio_end" }); // cierra el turno abierto del micrófono continuo
  }

  /** Botón "presionar para hablar" abajo. Corta a Paula si estaba hablando (RN-03.8). */
  press(): boolean {
    if (this.micMode !== "presionar" || !this.isReady || !this.capture || this.isPressed) return false;
    this.isPressed = true;
    this.clearProcessing();
    this.player.interrupt();
    this.tones.play("inicio_escucha");
    return true;
  }

  /** Botón arriba: sale lo pendiente y luego `audio_end` para que Paula procese el turno. */
  async release(): Promise<void> {
    if (!this.isPressed) return;
    this.isPressed = false;
    this.tones.play("fin_turno");
    this.armProcessing();
    this.draining++;
    try {
      await this.capture?.flush();
    } finally {
      this.draining--;
      this.send({ type: "audio_end" });
    }
  }

  async start(): Promise<void> {
    // la categoría de audio se pide antes de crear el AudioContext y abrir el micrófono
    if (this.variant.sesion && !setAudioSession("play-and-record")) this.noteVariant("sesion no disponible");
    showVariantLabel(this.variantName);
    await this.player.init();
    const socket = new WebSocket(this.opts.url);
    this.socket = socket;
    socket.onmessage = (e: MessageEvent<string>) => {
      if (typeof e.data === "string") this.handleEvent(e.data);
    };
    socket.onclose = () => {
      this.releaseMic();
      this.player.interrupt();
      if (!this.stopped) {
        this.tones.play("error_conexion");
        this.closePlayerLater();
      }
      this.opts.onClose?.();
    };
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = () => reject(new Error("No se pudo conectar con Paula."));
    });
    try {
      const capture = await startCapture(
        (pcm) => {
          const escuchando =
            this.isPressed || this.draining > 0 || (this.isReady && this.micMode === "continua");
          if (escuchando) this.send({ type: "audio", data: bytesToBase64(pcm) });
        },
        undefined,
        // con el botón presionado no hay nada que filtrar
        this.variant.compuerta
          ? () => (this.micMode === "continua" ? this.player.outputLevel() : null)
          : undefined,
      );
      // la sesión pudo cerrarse mientras se abría el micrófono: releaseMic() ya pasó
      if (socket.readyState === WebSocket.OPEN) this.capture = capture;
      else capture.stop();
    } catch (err) {
      // sin micrófono la sesión no se cierra: se conversa por texto (CA-03.17)
      this.captureError = err instanceof Error ? err : new Error(String(err));
    }
    void this.player.confirmOutput(); // sin await: play() puede quedar pendiente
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
      this.clearProcessing();
      // mientras el cliente mantiene el botón, el resto del audio anterior de Paula se descarta
      if (this.isPressed) return;
      this.player.enqueue(base64ToBytes(event.data));
    } else if (event.type === "ready") {
      this.isReady = true;
      this.micMode = this.choice ?? parseMicMode(event.modo_microfono) ?? DEFAULT_MIC_MODE;
      if (this.micMode === "continua" && !this.captureError) this.tones.play("inicio_escucha");
    } else if (event.type === "transcript") {
      // en continua no hay botón: la espera se cuenta desde lo último que dijo el cliente
      if (event.role === "paula") this.clearProcessing();
      else if (this.micMode === "continua") this.armProcessing();
    } else if (event.type === "error" || event.type === "fin") this.clearProcessing();
    this.opts.onEvent?.(event);
  }

  /** Envía el correo escrito en pantalla (RN-03.15). */
  sendCorreo(correo: string): void {
    this.send({ type: "correo", correo });
  }

  /** Mensaje escrito en la misma sesión (RN-03.24). El servidor lo devuelve como `transcript`. */
  sendTexto(texto: string): boolean {
    const limpio = texto.trim();
    if (!this.isReady || !limpio || limpio.length > MAX_TEXTO || this.socket?.readyState !== WebSocket.OPEN) return false;
    this.send({ type: "texto", texto: limpio });
    this.armProcessing();
    return true;
  }

  stop(): void {
    this.stopped = true;
    this.releaseMic();
    this.socket?.send(JSON.stringify({ type: "end" }));
    this.socket?.close();
    this.player.interrupt();
    this.tones.play("fin_sesion");
    this.closePlayerLater();
  }

  private send(message: Record<string, unknown>): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private armProcessing(): void {
    this.clearProcessing();
    this.processingTimer = setTimeout(() => {
      if (!this.player.playing) this.tones.play("procesando");
    }, PROCESSING_DELAY_MS);
  }

  private clearProcessing(): void {
    clearTimeout(this.processingTimer);
  }

  private closePlayerLater(): void {
    setTimeout(() => {
      void this.player.close();
      if (this.variant.sesion) setAudioSession("auto");
    }, TONE_TAIL_MS);
  }

  private releaseMic(): void {
    this.clearProcessing();
    this.isReady = false;
    this.isPressed = false;
    this.capture?.stop();
    this.capture = null;
  }
}
