import { startCapture, type Capture } from "./audio/capture.js";
import { Player } from "./audio/player.js";
import { AGENTE } from "./marca.js";
import { TONE_TAIL_MS, Tones } from "./audio/tones.js";
import { parseAudioVariant, setAudioSession, showVariantLabel } from "./audio/variant.js";

/** Espera sin respuesta de Paula antes del tono de "procesando" (RN-03.22). */
export const PROCESSING_DELAY_MS = 1500;
/** Mismo límite que valida el servidor en `{type:"texto"}`. */
export const MAX_TEXTO = 2000;
/** Tope para esperar la despedida, por si el navegador nunca reporta que terminó de sonar. */
export const MAX_DRAIN_MS = 30_000;
const DRAIN_POLL_MS = 100;
/** Tope para abrir /ws; sin él la pantalla puede quedarse en "Conectando" para siempre. */
export const CONNECT_TIMEOUT_MS = 10_000;

export type ServerEvent = { type: string; [key: string]: unknown };

export interface VoiceClientOptions {
  url?: string; // ws(s)://.../ws?token=... (token de POST /session); también se puede pasar a start()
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
 * El micrófono está activo desde el inicio; silenciarlo deja de enviar audio y manda `{type:"mic"}` (RN-03.20).
 * El cliente nunca corta a Paula por su cuenta (RN-03.21).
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

  private captureError: Error | null = null;
  private isReady = false;
  private isMuted = false;
  private stopped = false;
  private endedByServer = false;
  private preparing: Promise<void> | null = null;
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

  get ready(): boolean {
    return this.isReady;
  }

  /** Por qué no hay micrófono; la conversación sigue por texto (RN-03.17, RN-03.24). */
  get micError(): Error | null {
    return this.captureError;
  }

  get muted(): boolean {
    return this.isMuted;
  }

  /** Hay un micrófono abierto en una sesión lista: se puede silenciar. */
  get canMute(): boolean {
    return this.isReady && this.capture !== null;
  }

  /** Silencia o reactiva el micrófono sin volver a pedir permiso (RN-03.20, CA-03.14). */
  setMuted(muted: boolean): void {
    if (!this.canMute || muted === this.isMuted) return;
    this.isMuted = muted;
    this.capture!.setEnabled(!muted);
    this.send({ type: "mic", activo: !muted });
    this.tones.play(muted ? "fin_turno" : "inicio_escucha"); // RN-03.22
  }

  /**
   * Desbloquea el audio y pide el micrófono, antes de abrir la sesión: Paula saluda al conectar y conceder
   * el permiso después le cortaba el audio. Debe llamarse en el gesto del usuario (iOS).
   */
  prepare(): Promise<void> {
    this.preparing ??= this.openAudio();
    return this.preparing;
  }

  private async openAudio(): Promise<void> {
    // la categoría de audio se pide antes de crear el AudioContext y abrir el micrófono
    if (this.variant.sesion && !setAudioSession("play-and-record")) this.noteVariant("sesion no disponible");
    showVariantLabel(this.variantName);
    // los dos se piden sin ningún await de por medio, dentro del gesto
    const player = this.player.init();
    const mic = this.openMic();
    await player;
    await mic;
    if (!this.stopped) void this.player.confirmOutput(); // sin await: play() puede quedar pendiente
  }

  private async openMic(): Promise<void> {
    try {
      const capture = await startCapture(
        (pcm) => {
          if (this.isReady && !this.isMuted) this.send({ type: "audio", data: bytesToBase64(pcm) });
        },
        undefined,
        this.variant.compuerta ? () => this.player.outputLevel() : undefined,
      );
      // se pudo terminar mientras se pedía el permiso
      if (this.stopped) capture.stop();
      else this.capture = capture;
    } catch (err) {
      // sin micrófono la sesión no se cierra: se conversa por texto (CA-03.17)
      this.captureError = err instanceof Error ? err : new Error(String(err));
    }
  }

  /** Prepara (si falta) y abre la sesión; falla si /ws no abre a tiempo. */
  async start(url = this.opts.url ?? ""): Promise<void> {
    await this.prepare();
    if (this.stopped) return;
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onmessage = (e: MessageEvent<string>) => {
      if (typeof e.data === "string") this.handleEvent(e.data);
    };
    socket.onclose = () => {
      this.releaseMic();
      // tras `fin` el servidor cierra mientras la despedida aún suena: no se corta (RN-03.6)
      if (!this.endedByServer) this.player.interrupt();
      if (!this.stopped && !this.endedByServer) {
        this.tones.play("error_conexion");
        this.closePlayerLater();
      }
      this.opts.onClose?.();
    };
    await new Promise<void>((resolve, reject) => {
      const fail = () => {
        clearTimeout(timer);
        this.releaseMic();
        reject(new Error(`No se pudo conectar con ${AGENTE}.`));
      };
      const timer = setTimeout(() => {
        socket.close();
        fail();
      }, CONNECT_TIMEOUT_MS);
      socket.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      socket.onerror = fail;
    });
  }

  /** Suelta micrófono y audio cuando la sesión no llegó a abrirse. */
  discard(): void {
    this.stopped = true;
    this.releaseMic();
    void this.player.close();
    if (this.variant.sesion) setAudioSession("auto");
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
      this.player.enqueue(base64ToBytes(event.data));
    } else if (event.type === "ready") {
      this.isReady = true;
      if (!this.captureError) this.tones.play("inicio_escucha");
    } else if (event.type === "transcript") {
      // no hay fin de turno explícito: la espera se cuenta desde lo último que dijo el cliente
      if (event.role === "paula") this.clearProcessing();
      else this.armProcessing();
    } else if (event.type === "error") this.clearProcessing();
    else if (event.type === "fin") {
      this.endedByServer = true;
      this.releaseMic();
    }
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

  /** Se resuelve cuando termina de sonar lo encolado (la despedida de Paula). */
  async drain(): Promise<void> {
    for (let ms = 0; this.player.playing && ms < MAX_DRAIN_MS; ms += DRAIN_POLL_MS) {
      await new Promise((r) => setTimeout(r, DRAIN_POLL_MS));
    }
  }

  stop(): void {
    this.stopped = true;
    this.releaseMic();
    this.send({ type: "end" }); // nada si aún está conectando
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
    this.isMuted = false;
    this.capture?.stop();
    this.capture = null;
  }
}
