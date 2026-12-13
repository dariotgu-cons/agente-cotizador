// Puente Gemini Live (T-2.2, T-2.10): SPEC-03 RN-03.5, RN-03.8, RN-03.12, RN-03.18 a RN-03.21, RN-03.23, RN-03.24; SPEC-04 RN-04.15.
// El navegador nunca habla con Gemini (regla dura 4): este módulo vive en el servidor.
import { EndSensitivity, GoogleGenAI, Modality, StartSensitivity, type LiveConnectConfig, type FunctionDeclaration } from "@google/genai";
import { sinImagenes } from "@paula/agent";
import type { AudioDump } from "./audio-dump.js";
import type { FraseEspera } from "./frase-espera.js";
import { createMetricsTracker, type VoiceMetricsRecord } from "./metrics.js";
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
  /** Texto escrito por el cliente, por el mismo canal en tiempo real que la voz (RN-03.24). */
  sendUserText(text: string): void;
  /** El cliente silenció el micrófono: Gemini procesa el turno sin esperar más audio (RN-03.20). */
  endAudioStream(): void;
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
  getLimits?: () => Promise<Partial<VoiceLimits>>;
  /** Audio ya sintetizado de la frase de espera, o null si aún no está listo (RN-03.23). */
  fraseEspera?: () => FraseEspera | null;
  /** Guarda el audio de salida de cada sesión (diagnóstico). Sin valor, no se guarda nada. */
  dumpAudio?: (sessionId: string) => AudioDump;
  maxReintentos?: number;
  retryDelayMs?: number;
  /** Tope de retención del micrófono durante el saludo, por si nunca termina (DEC-45). */
  saludoMaxMs?: number;
  /** Tiempos por etapa en ms (diagnóstico de latencia). Sin valor, no se mide nada. */
  timing?: (etapa: string, ms: number) => void;
  /** T-2.6: recibe latencia y duración al cerrar la conversación (sin audio ni datos personales). */
  onMetrics?: (r: VoiceMetricsRecord) => void | Promise<void>;
}

export interface VoiceLimits {
  silencio_seg: number;
  duracion_max_min: number;
  espera_tool_ms: number;
  /** Energía RMS (PCM16, 0-32767) bajo la cual el audio se considera ruido y no voz (RN-03.21). */
  umbral_voz: number;
}
export const DEFAULT_VOICE_LIMITS: VoiceLimits = {
  silencio_seg: 10,
  duracion_max_min: 15,
  espera_tool_ms: 1_500,
  umbral_voz: 500,
};
/** Audio bajo que aún se deja pasar tras la voz, para no recortar finales de palabra. */
const COLA_VOZ_MS = 600;
/** Silencio con el que Gemini da por terminado lo que dijo el cliente (T-2.6, CA-03.11). Menos = pausas cortadas. */
const VAD_SILENCIO_MS = 500;
/** Ventana de energía del micrófono que se registra con cada `interrupted`. */
const VENTANA_ENERGIA_MS = 1_000;
const MAX_AVISOS = 2;
const DESPEDIDA_GRACIA_MS = 8_000;
const MOTIVO_FINALIZADA = "cotizacion_finalizada";
/** El navegador empieza a sonar después que el servidor: red y colchón del reproductor (DEC-45). */
const MARGEN_SALUDO_MS = 500;
const SALUDO_MAX_MS = 15_000;

export const CONNECTION_LOST_MESSAGE = "Se perdió la conexión";
const SALUDO_INICIAL = "Hola";

/** Config de la sesión Live: reanudación y compresión de contexto activas (RN-03.12, CA-03.6). */
export function buildLiveConfig(
  systemPrompt: string,
  handle: string | null,
  declarations: FunctionDeclaration[],
  voz?: string,
): LiveConnectConfig {
  return {
    responseModalities: [Modality.AUDIO],
    systemInstruction: systemPrompt,
    // Sin voz fija Gemini elige una distinta por sesión (RN-03.1, `voz_paula`).
    ...(voz ? { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voz } } } } : {}),
    ...(declarations.length ? { tools: [{ functionDeclarations: declarations }] } : {}),
    // Menos sensible al inicio de voz: máquinas y golpes no deben cortar a Paula (RN-03.21).
    realtimeInputConfig: {
      automaticActivityDetection: {
        startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
        endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
        silenceDurationMs: VAD_SILENCIO_MS,
      },
    },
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
  voz?: string;
}): LiveConnector {
  // El SDK usa `v1` por defecto y Live solo existe en `v1beta`: con `v1` el handshake responde 404.
  const ai = new GoogleGenAI({ apiKey: o.apiKey, httpOptions: { apiVersion: "v1beta" } });
  return async (handle, cb) => {
    const session = await ai.live.connect({
      model: o.model,
      config: buildLiveConfig(o.systemPrompt, handle, o.declarations, o.voz),
      callbacks: {
        onmessage: (m) => cb.onmessage(m as unknown as LiveMessage),
        onerror: (e) => cb.onerror?.(e),
        onclose: () => cb.onclose?.(),
      },
    });
    return {
      sendAudio: (data) => session.sendRealtimeInput({ audio: { data, mimeType: "audio/pcm;rate=16000" } }),
      sendText: (text) => session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true }),
      sendUserText: (text) => session.sendRealtimeInput({ text }),
      endAudioStream: () => session.sendRealtimeInput({ audioStreamEnd: true }),
      sendToolResponse: (functionResponses) => session.sendToolResponse({ functionResponses }),
      close: () => session.close(),
    };
  };
}

/** Energía RMS de un fragmento PCM16 little-endian (actividad de voz real, sin esperar la transcripción). */
function rmsPcm16(buf: Buffer): number {
  const n = Math.floor(buf.length / 2);
  if (n === 0) return 0;
  let suma = 0;
  for (let i = 0; i < n; i++) {
    const v = buf.readInt16LE(i * 2);
    suma += v * v;
  }
  return Math.sqrt(suma / n);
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
    const metrics = createMetricsTracker(sessionId);
    let reconnecting = false;
    let correoPendiente: ((c: string | null) => void) | null = null;
    let textoCliente = "";
    let textoPaula = "";
    let deps: SessionDeps | null = null;
    const dump = opts.dumpAudio?.(sessionId);
    let clienteRegistrado = false;
    // Medición de latencia (opts.timing): fin del último toolResponse.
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
    // Ruido, frase de espera y texto escrito (RN-03.21, RN-03.23, RN-03.24).
    let colaVozMs = 0;
    let energia: { at: number; rms: number }[] = [];
    let ultimoAudioMicAt: number | null = null;
    let finReproduccionAt = 0; // estimado: Gemini genera más rápido de lo que el navegador reproduce
    let toolsEnCurso = 0;
    // El saludo no se interrumpe: el micrófono se retiene hasta que termina de sonar (DEC-45).
    let saludoPendiente = true;
    let saludoGenerado = false;
    let saludoLimiteAt = Infinity;
    let esperaDicha = false;
    let esperaTimer: ReturnType<typeof setTimeout> | null = null;
    const textosPendientes: string[] = [];
    let textoEnviadoAt = 0;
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
    let micSilenciado = false;
    let despidiendo: string | null = null;
    const timersDuracion: ReturnType<typeof setTimeout>[] = [];
    let graciaTimer: ReturnType<typeof setTimeout> | null = null;
    // Tras finalizar, un `turnComplete` solo cuenta como despedida si Paula ya habló (RN-03.6).
    let despedidaConAudio = false;

    const pararSilencio = () => {
      if (silencioTimer) clearTimeout(silencioTimer);
      silencioTimer = null;
    };
    const finalizarSesion = (motivo: string) => {
      if (closed) return;
      if (graciaTimer) clearTimeout(graciaTimer);
      send({ type: "fin", motivo });
      cerrarSocket?.(motivo);
    };
    /** Mensaje interno a Gemini: lo que conteste no cuenta como latencia de respuesta. */
    const avisarPaula = (texto: string) => {
      metrics.discard();
      link?.sendText(texto);
    };
    /** Se cierra al terminar la despedida; si Gemini no responde, tras una gracia. */
    const armarGracia = (motivo: string) => {
      if (graciaTimer) clearTimeout(graciaTimer);
      graciaTimer = setTimeout(() => finalizarSesion(motivo), DESPEDIDA_GRACIA_MS);
    };
    /** Sin `instruccion` no se le pide nada a Paula: el prompt ya la hace despedirse tras finalizar. */
    const despedir = (motivo: string, instruccion?: string) => {
      if (closed || despidiendo) return;
      despidiendo = motivo;
      pararSilencio();
      if (instruccion) avisarPaula(instruccion);
      armarGracia(motivo);
    };
    const armarSilencio = () => {
      pararSilencio();
      // Silenciado a propósito (p. ej. para escribir): ni aviso ni cierre por silencio (RN-03.11, DEC-43).
      if (closed || despidiendo || micSilenciado) return;
      silencioTimer = setTimeout(() => {
        silencioTimer = null;
        if (avisos >= MAX_AVISOS) {
          despedir("silencio", "[Sistema] El cliente no responde. Despídete en una frase corta y cordial; su cotización queda guardada.");
        } else {
          avisos++;
          avisarPaula("[Sistema] El cliente lleva un rato en silencio. Pregunta en una frase corta si sigue ahí.");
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
            () => avisarPaula("[Sistema] Queda aproximadamente un minuto de sesión. Propón al cliente finalizar la cotización ahora."),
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
      pararEspera();
    };

    const pararEspera = () => {
      if (esperaTimer) clearTimeout(esperaTimer);
      esperaTimer = null;
    };

    const solicitarCorreo = (): Promise<string | null> =>
      new Promise((resolve) => {
        pararEspera(); // esperar al cliente no es una tool lenta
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

    function retieneMicrofono(): boolean {
      if (!saludoPendiente) return false;
      const ahora = Date.now();
      const sono = saludoGenerado && ahora >= finReproduccionAt + MARGEN_SALUDO_MS;
      if (sono || ahora >= saludoLimiteAt) saludoPendiente = false;
      return saludoPendiente;
    }

    function enviarAudioPaula(data: string): void {
      // PCM16 a 24 kHz: 48 bytes por milisegundo.
      finReproduccionAt = Math.max(Date.now(), finReproduccionAt) + Buffer.byteLength(data, "base64") / 48;
      dump?.add(data);
      send({ type: "audio", data });
    }

    /** Lo escrito espera a que terminen las tools: un texto en medio haría que Gemini cancele la llamada. */
    function enviarTextos(): void {
      while (!closed && link && deps && toolsEnCurso === 0 && textosPendientes.length) {
        const texto = textosPendientes.shift()!;
        vaciarPaula();
        vaciarCliente();
        textoCliente = texto;
        vaciarCliente();
        esperaDicha = false;
        metrics.discard();
        link.sendUserText(texto);
        textoEnviadoAt = Date.now();
      }
    }

    /** RN-03.23: la frase va como audio directo al navegador; hablarle a Gemini cancelaría la tool en curso. */
    function decirFraseEspera(): void {
      esperaTimer = null;
      const frase = opts.fraseEspera?.();
      if (closed || despidiendo || esperaDicha || !frase) return;
      esperaDicha = true;
      vaciarPaula();
      frase.audio.forEach(enviarAudioPaula);
      textoPaula = frase.texto;
      vaciarPaula();
    }

    /** Diagnóstico de cortes de voz: ¿interrupción real o ruido? Sin audio, texto ni datos personales. */
    function registrarInterrupcion(): void {
      const ahora = Date.now();
      const rms = energia.filter((e) => ahora - e.at <= VENTANA_ENERGIA_MS).map((e) => e.rms);
      console.log(
        `[voz] interrupted ${JSON.stringify({
          hora: new Date(ahora).toISOString(),
          paula_hablaba: finReproduccionAt > ahora,
          tras_texto: ahora - textoEnviadoAt < 2_000, // escribir también interrumpe: no es ruido
          rms_mic_max: Math.round(Math.max(0, ...rms)),
          rms_mic_media: Math.round(rms.reduce((a, b) => a + b, 0) / (rms.length || 1)),
          umbral_voz: limits.umbral_voz,
          ms_desde_audio_mic: ultimoAudioMicAt === null ? null : ahora - ultimoAudioMicAt,
          con_transcripcion: textoCliente.trim() !== "",
          tools_en_curso: toolsEnCurso,
        })}`,
      );
      finReproduccionAt = 0;
    }

    /** Eventos al navegador: salen del servidor con datos de las tools, no del modelo (RN-04.15). */
    async function emitirEventos(name: string, salida: unknown): Promise<void> {
      const o = (salida ?? {}) as Record<string, unknown>;
      if (name === "registrar_cliente" && typeof o.cliente_id === "string") clienteRegistrado = true;
      if (name === "buscar_productos" && Array.isArray(o.resultados)) {
        send({ type: "productos_sugeridos", productos: o.resultados });
      } else if (
        (name === "agregar_item" && o.agregado === true) ||
        (name === "actualizar_item" && o.actualizado === true) ||
        name === "ver_cotizacion"
      ) {
        const cotizacion = await medir("ver()", () => deps!.ver());
        // Paula llama ver_cotizacion para leer el resumen antes de finalizar (RN-04.18).
        const lineas = (cotizacion as { lineas?: unknown[] } | null)?.lineas ?? [];
        const confirmar = name === "ver_cotizacion" && clienteRegistrado && lineas.length > 0 && !o.folio;
        send({ type: "cotizacion_actualizada", cotizacion, ...(confirmar ? { confirmar } : {}) });
      } else if (name === "finalizar_cotizacion" && o.finalizada === true && typeof o.url === "string") {
        send({ type: "cotizacion_finalizada", url: o.url });
      }
    }

    async function atenderTools(calls: NonNullable<LiveMessage["toolCall"]>["functionCalls"]): Promise<void> {
      vaciarCliente();
      const responses: { id?: string; name?: string; response: Record<string, unknown> }[] = [];
      const eventos: Promise<void>[] = [];
      let finalizada = false;
      toolsEnCurso++;
      pararEspera();
      if (!esperaDicha) esperaTimer = setTimeout(decirFraseEspera, limits.espera_tool_ms);
      try {
        for (const fc of calls ?? []) {
          const name = fc.name ?? "";
          const salida = await medir(`tool ${name}`, () => deps!.ejecutar(name, fc.args ?? {}));
          void guardar({ rol: "tool", tool: name, datos: { args: fc.args, salida } });
          if (name === "finalizar_cotizacion" && (salida as { finalizada?: unknown } | null)?.finalizada === true) {
            finalizada = true;
          }
          // Los eventos al navegador (p. ej. releer la cotización) no bloquean la respuesta a Gemini.
          eventos.push(emitirEventos(name, salida));
          responses.push({ id: fc.id, name, response: { output: sinImagenes(salida) } as Record<string, unknown> });
        }
        link?.sendToolResponse(responses);
        if (finalizada) despedir(MOTIVO_FINALIZADA); // RN-03.6
        if (opts.timing) toolRespAt = performance.now();
      } finally {
        toolsEnCurso--;
        if (toolsEnCurso === 0) pararEspera();
      }
      enviarTextos();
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
            const latencia = metrics.paulaAudio();
            if (opts.timing) {
              if (toolRespAt !== null) opts.timing("toolResponse -> primer audio (Gemini)", performance.now() - toolRespAt);
              else if (latencia !== null) opts.timing("ultima voz del cliente -> primer audio (Gemini+VAD)", latencia);
              toolRespAt = null;
            }
            enviarAudioPaula(p.inlineData.data);
            if (despidiendo) {
              despedidaConAudio = true;
              armarGracia(despidiendo);
            }
          }
        }
        if (sc.inputTranscription?.text) {
          metrics.clientWords();
          textoCliente += sc.inputTranscription.text;
          vozCliente();
        }
        if (sc.outputTranscription?.text) {
          vaciarCliente();
          textoPaula += sc.outputTranscription.text;
        }
        if (sc.interrupted) {
          send({ type: "interrupted" }); // RN-03.8
          saludoPendiente = false; // cortado por lo escrito: ya no hay saludo que proteger
          despedidaConAudio = false; // la despedida cortada no cuenta: falta la respuesta siguiente
          metrics.turnEnd();
          registrarInterrupcion();
          pararEspera();
          vaciarCliente();
          vaciarPaula();
        }
        if (sc.turnComplete) {
          saludoGenerado = true;
          metrics.turnEnd();
          if (toolsEnCurso === 0) esperaDicha = false;
          vaciarCliente();
          vaciarPaula();
          if (!despidiendo) armarSilencio();
          else if (despidiendo !== MOTIVO_FINALIZADA || despedidaConAudio) finalizarSesion(despidiendo);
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
      metrics.turnEnd(); // el turnComplete de la conexión anterior ya no llegará
      if (previo) saludoPendiente = false; // el saludo de la conexión anterior ya no terminará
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
        limits = { ...DEFAULT_VOICE_LIMITS, ...lim };
        deps = d;
        opts.fraseEspera?.(); // empieza a sintetizarla antes de que haga falta
        (await medir("arranque: conexion Gemini", () => abrir(null))).sendText(SALUDO_INICIAL);
        saludoLimiteAt = Date.now() + (opts.saludoMaxMs ?? SALUDO_MAX_MS);
        iniciarDuracion();
        enviarTextos();
      } catch (err) {
        logVoiceError("arranque de sesion", err);
        send({ type: "error", message: CONNECTION_LOST_MESSAGE });
      }
    })();

    return {
      onClientMessage(msg: ClientMessage) {
        if (msg.type === "audio") {
          if (retieneMicrofono()) return; // ni voz, ni ruido, ni eco cortan el saludo (RN-03.21)
          // La transcripción de entrada llega tarde: la voz real se detecta por energía (RN-03.11).
          const buf = Buffer.from(msg.data, "base64");
          const rms = rmsPcm16(buf);
          const ahora = Date.now();
          ultimoAudioMicAt = ahora;
          energia = energia.filter((e) => ahora - e.at <= VENTANA_ENERGIA_MS);
          energia.push({ at: ahora, rms });
          const esVoz = rms >= limits.umbral_voz;
          let data = msg.data;
          if (esVoz) colaVozMs = COLA_VOZ_MS;
          else if (colaVozMs > 0) colaVozMs -= buf.length / 32; // PCM16 a 16 kHz: 32 bytes por ms
          else if (rms > 0) data = Buffer.alloc(buf.length).toString("base64"); // ruido -> silencio (RN-03.21)
          if (esVoz && !despidiendo) {
            // La energía solo aplaza el aviso: un golpe sin palabras no lo apaga ni reinicia los avisos (RN-03.11, RN-03.21).
            if (silencioTimer) armarSilencio();
            metrics.clientVoice();
            toolRespAt = null;
          }
          link?.sendAudio(data);
        } else if (msg.type === "mic") {
          micSilenciado = !msg.activo;
          avisos = 0;
          if (msg.activo) armarSilencio();
          else {
            pararSilencio();
            colaVozMs = 0;
            link?.endAudioStream();
          }
        } else if (msg.type === "texto") {
          if (despidiendo) return;
          vozCliente();
          textosPendientes.push(msg.texto);
          enviarTextos();
        } else if (msg.type === "correo") {
          const r = correoPendiente;
          correoPendiente = null;
          r?.(msg.correo);
        } else if (msg.type === "audio_stats") {
          const { type: _type, ...stats } = msg;
          console.log(`[voz] reproductor ${JSON.stringify(stats)}`);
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
        await dump?.close().catch((err: unknown) => logVoiceError("volcado de audio", err));
        try {
          await opts.onMetrics?.(metrics.finish());
        } catch {
          // la métrica nunca rompe el cierre
        }
        await cola;
      },
    };
  };
}

export type { ServerMessage };
