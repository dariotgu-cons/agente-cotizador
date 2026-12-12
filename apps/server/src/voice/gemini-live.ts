// Puente Gemini Live (T-2.2): SPEC-03 RN-03.5, RN-03.8, RN-03.12, RN-03.18, RN-03.19; SPEC-04 RN-04.15.
// El navegador nunca habla con Gemini (regla dura 4): este módulo vive en el servidor.
import { GoogleGenAI, Modality, type LiveConnectConfig, type FunctionDeclaration } from "@google/genai";
import type { BridgeFactory, ClientMessage, ServerMessage, VoiceBridge } from "./protocol.js";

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
  sendToolResponse(responses: { id?: string; name?: string; response: Record<string, unknown> }[]): void;
  close(): void;
}

export type LiveConnector = (handle: string | null, cb: LiveCallbacks) => Promise<LiveLink>;

export interface MensajeGuardado {
  rol: "cliente" | "paula" | "tool";
  contenido?: string;
  tool?: string;
  datos?: unknown;
}

/** Lo que el puente necesita por sesión: las tools reales (misma lógica que T-1.6) y la persistencia. */
export interface SessionDeps {
  ejecutar: (name: string, args: unknown) => Promise<unknown>;
  /** Estado actual de la cotización, calculado en servidor (nunca por el modelo). */
  ver: () => Promise<unknown>;
  guardar: (m: MensajeGuardado) => Promise<void>;
}

export interface BridgeOptions {
  connect: LiveConnector;
  createDeps: (ctx: {
    sessionId: string;
    /** Emite `pedir_correo` y espera el mensaje `correo` del cliente (null si lo omite). */
    solicitarCorreo: (motivo: "cotizacion" | "escalamiento") => Promise<string | null>;
  }) => Promise<SessionDeps>;
  /** Límites de la sesión desde `configuracion` (RN-03.11, RN-03.12). */
  getLimits?: () => Promise<VoiceLimits>;
  maxReintentos?: number;
  retryDelayMs?: number;
  /** Tiempos por etapa en ms (diagnóstico de latencia). Sin valor, no se mide nada. */
  timing?: (etapa: string, ms: number) => void;
}

export interface VoiceLimits {
  silencio_seg: number;
  duracion_max_min: number;
}
export const DEFAULT_VOICE_LIMITS: VoiceLimits = { silencio_seg: 10, duracion_max_min: 15 };
const MAX_AVISOS = 2;
const DESPEDIDA_GRACIA_MS = 8_000;

export const CONNECTION_LOST_MESSAGE = "Se perdió la conexión";
const SALUDO_INICIAL = "Hola";

/** Config de la sesión Live: reanudación y compresión de contexto activas (RN-03.12, CA-03.6). */
export function buildLiveConfig(
  systemPrompt: string,
  handle: string | null,
  declarations: FunctionDeclaration[],
): LiveConnectConfig {
  return {
    responseModalities: [Modality.AUDIO],
    systemInstruction: systemPrompt,
    tools: [{ functionDeclarations: declarations }],
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    sessionResumption: handle ? { handle } : {},
    contextWindowCompression: { slidingWindow: {} },
  };
}

/** Conector real contra Gemini Live. */
export function createGeminiConnector(o: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  declarations: FunctionDeclaration[];
}): LiveConnector {
  // El SDK usa `v1` por defecto y Live solo existe en `v1beta`: con `v1` el handshake responde 404.
  const ai = new GoogleGenAI({ apiKey: o.apiKey, httpOptions: { apiVersion: "v1beta" } });
  return async (handle, cb) => {
    const session = await ai.live.connect({
      model: o.model,
      config: buildLiveConfig(o.systemPrompt, handle, o.declarations),
      callbacks: {
        onmessage: (m) => cb.onmessage(m as unknown as LiveMessage),
        onerror: (e) => cb.onerror?.(e),
        onclose: () => cb.onclose?.(),
      },
    });
    return {
      sendAudio: (data) => session.sendRealtimeInput({ audio: { data, mimeType: "audio/pcm;rate=16000" } }),
      sendText: (text) => session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true }),
      sendToolResponse: (functionResponses) => session.sendToolResponse({ functionResponses }),
      close: () => session.close(),
    };
  };
}

/** RMS mínimo (Int16, 0-32768) para considerar que el cliente está hablando y no solo ruido de fondo. */
const UMBRAL_VOZ_RMS = 500;

/** Energía de un fragmento PCM16 little-endian en base64 (actividad de voz real, sin esperar la transcripción). */
export function hayVozPcm16(base64: string): boolean {
  const buf = Buffer.from(base64, "base64");
  const n = Math.floor(buf.length / 2);
  if (n === 0) return false;
  let suma = 0;
  for (let i = 0; i < n; i++) {
    const v = buf.readInt16LE(i * 2);
    suma += v * v;
  }
  return Math.sqrt(suma / n) >= UMBRAL_VOZ_RMS;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Registra fallos del puente de voz (solo el mensaje; nunca llaves ni audio). */
function logVoiceError(donde: string, err: unknown): void {
  const msg = err instanceof Error ? err.message : typeof err === "object" ? JSON.stringify(err) : String(err);
  console.error(`[voz] ${donde}: ${msg.slice(0, 500)}`);
}

export function createGeminiLiveBridgeFactory(opts: BridgeOptions): BridgeFactory {
  const maxReintentos = opts.maxReintentos ?? 3;
  const retryDelayMs = opts.retryDelayMs ?? 500;

  return ({ sessionId, send, close: cerrarSocket }): VoiceBridge => {
    let link: LiveLink | null = null;
    let handle: string | null = null;
    let closed = false;
    let reconnecting = false;
    let correoPendiente: ((c: string | null) => void) | null = null;
    let textoCliente = "";
    let textoPaula = "";
    let deps: SessionDeps | null = null;
    // Medición de latencia (opts.timing): última energía de voz del cliente y fin del último toolResponse.
    let ultimaVozAt: number | null = null;
    let toolRespAt: number | null = null;
    const medir = async <T>(etapa: string, fn: () => Promise<T>): Promise<T> => {
      if (!opts.timing) return fn();
      const t0 = performance.now();
      try {
        return await fn();
      } finally {
        opts.timing(etapa, performance.now() - t0);
      }
    };
    // Cola: garantiza orden de escritura en `mensajes` (CA-03.10).
    let cola: Promise<unknown> = Promise.resolve();
    const enCola = <T>(fn: () => Promise<T>): Promise<T> => {
      const p = cola.then(fn, fn);
      cola = p.catch(() => undefined);
      return p;
    };

    // Silencio (RN-03.11) y duración (RN-03.12).
    let limits: VoiceLimits = DEFAULT_VOICE_LIMITS;
    let silencioTimer: ReturnType<typeof setTimeout> | null = null;
    let avisos = 0;
    let despidiendo: string | null = null;
    const timersDuracion: ReturnType<typeof setTimeout>[] = [];
    let graciaTimer: ReturnType<typeof setTimeout> | null = null;

    const pararSilencio = () => {
      if (silencioTimer) clearTimeout(silencioTimer);
      silencioTimer = null;
    };
    const finalizarSesion = (motivo: string) => {
      if (closed) return;
      send({ type: "fin", motivo });
      cerrarSocket?.(motivo);
    };
    const despedir = (motivo: string, instruccion: string) => {
      if (closed || despidiendo) return;
      despidiendo = motivo;
      pararSilencio();
      link?.sendText(instruccion);
      // Se cierra al terminar la despedida; si Gemini no responde, tras una gracia.
      graciaTimer = setTimeout(() => finalizarSesion(motivo), DESPEDIDA_GRACIA_MS);
    };
    const armarSilencio = () => {
      pararSilencio();
      if (closed || despidiendo) return;
      silencioTimer = setTimeout(() => {
        silencioTimer = null;
        if (avisos >= MAX_AVISOS) {
          despedir("silencio", "[Sistema] El cliente no responde. Despídete en una frase corta y cordial; su cotización queda guardada.");
        } else {
          avisos++;
          link?.sendText("[Sistema] El cliente lleva un rato en silencio. Pregunta en una frase corta si sigue ahí.");
        }
      }, limits.silencio_seg * 1000);
    };
    const vozCliente = () => {
      avisos = 0;
      pararSilencio();
    };
    const iniciarDuracion = () => {
      const maxMs = limits.duracion_max_min * 60_000;
      if (maxMs > 60_000) {
        timersDuracion.push(
          setTimeout(
            () => link?.sendText("[Sistema] Queda aproximadamente un minuto de sesión. Propón al cliente finalizar la cotización ahora."),
            maxMs - 60_000,
          ),
        );
      }
      timersDuracion.push(
        setTimeout(
          () => despedir("duracion_maxima", "[Sistema] Se acabó el tiempo de la sesión. Despídete en una frase corta; la cotización queda guardada."),
          maxMs,
        ),
      );
    };
    const limpiarTimers = () => {
      pararSilencio();
      timersDuracion.forEach(clearTimeout);
      if (graciaTimer) clearTimeout(graciaTimer);
    };

    const solicitarCorreo = (): Promise<string | null> =>
      new Promise((resolve) => {
        correoPendiente?.(null);
        correoPendiente = resolve;
        send({ type: "pedir_correo" });
      });

    const guardar = (m: MensajeGuardado) => enCola(async () => void (await deps?.guardar(m)));

    const vaciarCliente = () => {
      const t = textoCliente.trim();
      textoCliente = "";
      if (!t) return;
      send({ type: "transcript", role: "user", text: t });
      void guardar({ rol: "cliente", contenido: t });
    };
    const vaciarPaula = () => {
      const t = textoPaula.trim();
      textoPaula = "";
      if (!t) return;
      send({ type: "transcript", role: "paula", text: t });
      void guardar({ rol: "paula", contenido: t });
    };

    /** Eventos al navegador: salen del servidor con datos de las tools, no del modelo (RN-04.15). */
    async function emitirEventos(name: string, salida: unknown): Promise<void> {
      const o = (salida ?? {}) as Record<string, unknown>;
      if (name === "buscar_productos" && Array.isArray(o.resultados)) {
        send({ type: "productos_sugeridos", productos: o.resultados });
      } else if (
        (name === "agregar_item" && o.agregado === true) ||
        (name === "actualizar_item" && o.actualizado === true) ||
        name === "ver_cotizacion"
      ) {
        send({ type: "cotizacion_actualizada", cotizacion: await medir("ver()", () => deps!.ver()) });
      } else if (name === "finalizar_cotizacion" && o.finalizada === true && typeof o.url === "string") {
        send({ type: "cotizacion_finalizada", url: o.url });
      }
    }

    async function atenderTools(calls: NonNullable<LiveMessage["toolCall"]>["functionCalls"]): Promise<void> {
      vaciarCliente();
      const responses: { id?: string; name?: string; response: Record<string, unknown> }[] = [];
      const eventos: Promise<void>[] = [];
      for (const fc of calls ?? []) {
        const name = fc.name ?? "";
        const salida = await medir(`tool ${name}`, () => deps!.ejecutar(name, fc.args ?? {}));
        void guardar({ rol: "tool", tool: name, datos: { args: fc.args, salida } });
        // Los eventos al navegador (p. ej. releer la cotización) no bloquean la respuesta a Gemini.
        eventos.push(emitirEventos(name, salida));
        responses.push({ id: fc.id, name, response: { output: salida } as Record<string, unknown> });
      }
      link?.sendToolResponse(responses);
      if (opts.timing) toolRespAt = performance.now();
      await Promise.all(eventos);
    }

    function onMessage(from: LiveLink | null, m: LiveMessage): void {
      if (closed || from !== link) return;
      if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) {
        handle = m.sessionResumptionUpdate.newHandle;
      }
      if (m.goAway) void reconectar(true);
      const sc = m.serverContent;
      if (sc) {
        for (const p of sc.modelTurn?.parts ?? []) {
          if (p.inlineData?.data) {
            if (opts.timing) {
              const ahora = performance.now();
              if (toolRespAt !== null) opts.timing("toolResponse -> primer audio (Gemini)", ahora - toolRespAt);
              else if (ultimaVozAt !== null) opts.timing("ultima voz del cliente -> primer audio (Gemini+VAD)", ahora - ultimaVozAt);
              toolRespAt = null;
              ultimaVozAt = null;
            }
            send({ type: "audio", data: p.inlineData.data });
          }
        }
        if (sc.inputTranscription?.text) {
          textoCliente += sc.inputTranscription.text;
          vozCliente();
        }
        if (sc.outputTranscription?.text) {
          vaciarCliente();
          textoPaula += sc.outputTranscription.text;
        }
        if (sc.interrupted) {
          send({ type: "interrupted" }); // RN-03.8
          vaciarCliente();
          vaciarPaula();
        }
        if (sc.turnComplete) {
          vaciarCliente();
          vaciarPaula();
          if (despidiendo) finalizarSesion(despidiendo);
          else armarSilencio();
        }
      }
      if (m.toolCall?.functionCalls?.length) {
        void atenderTools(m.toolCall.functionCalls).catch(() => send({ type: "error", message: "error_interno" }));
      }
    }

    async function abrir(h: string | null): Promise<LiveLink> {
      const cb: LiveCallbacks = {
        onmessage: (m) => onMessage(nuevo, m),
        onclose: () => {
          if (!closed && nuevo === link) void reconectar(false);
        },
        onerror: (e) => logVoiceError("gemini.onerror", e),
      };
      let nuevo: LiveLink | null = null;
      nuevo = await opts.connect(h, cb);
      const previo = link;
      link = nuevo;
      previo?.close();
      return nuevo;
    }

    /** RN-03.12 (renovación transparente) y RN-03.18 (hasta 3 reintentos con reanudación). */
    async function reconectar(renovacion: boolean): Promise<void> {
      if (reconnecting || closed) return;
      reconnecting = true;
      try {
        for (let i = 0; i < maxReintentos; i++) {
          try {
            await abrir(handle);
            return;
          } catch (err) {
            logVoiceError(`reconexion intento ${i + 1}/${maxReintentos}`, err);
            if (retryDelayMs > 0) await sleep(retryDelayMs);
          }
        }
        if (renovacion && link) return; // la conexión vigente sigue viva; se reintentará con el siguiente aviso o corte
        send({ type: "error", message: CONNECTION_LOST_MESSAGE });
      } finally {
        reconnecting = false;
      }
    }

    // Arranque: Paula habla primero (RN-03.5).
    void (async () => {
      try {
        // Límites y deps no dependen entre sí: en paralelo.
        const [lim, d] = await Promise.all([
          opts.getLimits?.().catch(() => undefined),
          medir("arranque: createDeps", () => opts.createDeps({ sessionId, solicitarCorreo: () => solicitarCorreo() })),
        ]);
        limits = lim ?? DEFAULT_VOICE_LIMITS;
        deps = d;
        (await medir("arranque: conexion Gemini", () => abrir(null))).sendText(SALUDO_INICIAL);
        iniciarDuracion();
      } catch (err) {
        logVoiceError("arranque de sesion", err);
        send({ type: "error", message: CONNECTION_LOST_MESSAGE });
      }
    })();

    return {
      onClientMessage(msg: ClientMessage) {
        if (msg.type === "audio") {
          // La transcripción de entrada llega tarde: la voz real se detecta por energía (RN-03.11).
          if (!despidiendo && hayVozPcm16(msg.data)) {
            vozCliente();
            if (opts.timing) {
              ultimaVozAt = performance.now();
              toolRespAt = null;
            }
          }
          link?.sendAudio(msg.data);
        }
        else if (msg.type === "correo") {
          const r = correoPendiente;
          correoPendiente = null;
          r?.(msg.correo);
        }
      },
      async close() {
        if (closed) return;
        closed = true;
        limpiarTimers();
        correoPendiente?.(null);
        correoPendiente = null;
        vaciarCliente();
        vaciarPaula();
        link?.close();
        await cola;
      },
    };
  };
}

export type { ServerMessage };
