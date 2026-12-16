// Cableado de producción del puente: Gemini Live + tools reales + persistencia en `mensajes` (RN-03.19).
import { mensajes, createDb } from "@paula/db";
import {
  buildSystemPrompt, fechaEnZona, cargarConfig, cargarReglas, correoSchema, createCatalogoRepo, createCotizacionRepo, crearConversacion,
  ejecutarTool, functionDeclarations, imagenProducto, leerCorreoValido, ttlCache, verCotizacion, type ToolDeps,
} from "@paula/agent";
import { cargarVertical, type PaqueteCargado } from "@paula/vertical";
import { DEFAULT_ADMIN_SETTINGS, type AdminSettings } from "../admin/settings.js";
import type { Config } from "../config.js";
import { createAudioDump } from "./audio-dump.js";
import { DEFAULT_VOICE_LIMITS, createGeminiLiveBridgeFactory } from "./gemini-live.js";
import { createFraseEspera } from "./frase-espera.js";
import { createVoiceProvider } from "./provider.js";
import { fileMetricsSink } from "./metrics.js";
import type { BridgeFactory } from "./protocol.js";
import { DEFAULT_LIMITS, type SessionLimits } from "./sessions.js";

/** YYYY-MM-DD en la zona horaria de la instancia (RN-10.7). */
const hoyDe = (cfg: Record<string, string>) => () => fechaEnZona(cfg.zona_horaria);

// Cachés de TTL corto (la base está a ~140 ms por viaje). Nunca incluyen existencias (RN-06.4, RN-06.12).
const TTL_CONFIG_MS = 10_000;
const TTL_REGLAS_MS = 5_000;
const TTL_IMAGENES_MS = 30_000;

/** `voz_paula` de `configuracion` (SPEC-03, RN-03.1). */
const vozPaula = (cfg: Record<string, string>) => cfg.voz_paula || "Kore";

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

/** Cableado de producción: puente de voz y límites leídos de `configuracion` (RN-03.11, RN-03.12, RN-03.13). */
export function createProductionRuntime(config: Config): {
  createBridge: BridgeFactory;
  getSessionLimits: () => Promise<SessionLimits>;
  getAdminSettings: () => Promise<AdminSettings>;
  db: ReturnType<typeof createDb>["db"];
} {
  const vertical = cargarVertical(config.VERTICAL);
  const { db } = createDb(config.DATABASE_URL);
  const cargarConfigCache = ttlCache(TTL_CONFIG_MS, () => cargarConfig(db));
  return {
    createBridge: buildBridgeFactory(config, db, cargarConfigCache, vertical),
    getSessionLimits: async () => {
      const cfg = await cargarConfigCache();
      return {
        sesiones_por_ip_hora: num(cfg.sesiones_por_ip_hora, DEFAULT_LIMITS.sesiones_por_ip_hora),
        sesiones_simultaneas: num(cfg.sesiones_simultaneas, DEFAULT_LIMITS.sesiones_simultaneas),
      };
    },
    getAdminSettings: async () => {
      const cfg = await cargarConfigCache();
      return {
        sesion_horas: num(cfg.sesion_horas, DEFAULT_ADMIN_SETTINGS.sesion_horas),
        max_intentos_login: num(cfg.max_intentos_login, DEFAULT_ADMIN_SETTINGS.max_intentos_login),
        bloqueo_minutos: num(cfg.bloqueo_minutos, DEFAULT_ADMIN_SETTINGS.bloqueo_minutos),
      };
    },
    db,
  };
}

function buildBridgeFactory(
  config: Config,
  db: ReturnType<typeof createDb>["db"],
  cargarConfigCache: () => Promise<Record<string, string>>,
  vertical: PaqueteCargado,
): BridgeFactory {
  const reglasCache = ttlCache(TTL_REGLAS_MS, () => cargarReglas(db));
  const imagenesCache = ttlCache(TTL_IMAGENES_MS, async () =>
    new Map(
      (await createCatalogoRepo(db).listarActivos()).map((p) => [p.sku, imagenProducto(p.imagen_url, p.categoria)]),
    ),
  );
  // Misma voz que la conversación: si no, la frase de espera suena a otra persona (RN-03.23).
  const fraseEspera = createFraseEspera(async (handle, cb) => {
    const connector = createVoiceProvider({
      provider: config.VOICE_PROVIDER,
      apiKey: config.GEMINI_API_KEY,
      model: config.GEMINI_LIVE_MODEL,
      systemPrompt: "Eres una locutora. Di exactamente la frase que te den, en español, sin agregar nada.",
      declarations: [],
      voz: vozPaula(await cargarConfigCache()),
    });
    return connector.connect(handle, cb);
  });
  return createGeminiLiveBridgeFactory({
    onMetrics: fileMetricsSink(),
    fraseEspera,
    dumpAudio: process.env.VOICE_DUMP_DIR ? createAudioDump(process.env.VOICE_DUMP_DIR) : undefined,
    timing: process.env.VOICE_TIMING === "1" ? (etapa, ms) => console.log(`[voz-t] ${etapa}: ${ms.toFixed(0)} ms`) : undefined,
    getLimits: async () => {
      const cfg = await cargarConfigCache();
      return {
        silencio_seg: num(cfg.silencio_seg, DEFAULT_VOICE_LIMITS.silencio_seg),
        duracion_max_min: num(cfg.duracion_max_min, DEFAULT_VOICE_LIMITS.duracion_max_min),
        espera_tool_ms: num(cfg.espera_tool_ms, DEFAULT_VOICE_LIMITS.espera_tool_ms),
        umbral_voz: num(cfg.umbral_voz, DEFAULT_VOICE_LIMITS.umbral_voz),
      };
    },
    connect: async (handle, cb) => {
      const cfg = await cargarConfigCache();
      const connector = createVoiceProvider({
        provider: config.VOICE_PROVIDER,
        apiKey: config.GEMINI_API_KEY,
        model: config.GEMINI_LIVE_MODEL,
        systemPrompt: buildSystemPrompt({
          nombre_empresa: cfg.nombre_empresa ?? vertical.config.marca.nombre_empresa,
          agente_nombre: vertical.config.agente.nombre,
          estilo_venta: vertical.config.agente.estilo_venta,
          dominio: vertical.dominio,
          modulos: vertical.config.modulos,
          max_lineas: Number(cfg.max_lineas ?? 20),
          max_alternativas_agotado: Number(cfg.max_alternativas_agotado ?? 2),
          moneda: cfg.moneda,
          impuesto_nombre: cfg.impuesto_nombre,
        }),
        declarations: functionDeclarations(),
        voz: vozPaula(cfg),
      });
      return connector.connect(handle, cb);
    },
    createDeps: async ({ solicitarCorreo }) => {
      const [cfg, conversacionId] = await Promise.all([cargarConfigCache(), crearConversacion(db)]);
      const iva_pct = cfg.iva_pct ?? "0.13";
      const hoy = hoyDe(cfg);
      const deps: ToolDeps = {
        conversacionId,
        catalogo: createCatalogoRepo(db),
        productos: createCatalogoRepo(db),
        cotizaciones: createCotizacionRepo(db, { iva_pct, moneda: cfg.moneda, impuesto_nombre: cfg.impuesto_nombre, hoy, reglas: reglasCache }),
        reglas: reglasCache,
        config: {
          iva_pct,
          moneda: cfg.moneda,
          impuesto_nombre: cfg.impuesto_nombre,
          max_lineas: Number(cfg.max_lineas ?? 20),
          max_alternativas_agotado: Number(cfg.max_alternativas_agotado ?? 2),
          vigencia_dias: Number(cfg.vigencia_dias ?? 15),
          public_base_url: config.PUBLIC_BASE_URL,
        },
        hoy,
        maxResultados: Number(cfg.max_resultados_busqueda ?? 5),
        atributos: vertical.config.catalogo.atributos,
        codigosAlternos: vertical.config.modulos.codigos_alternos,
        plazoEntrega: vertical.config.modulos.plazo_entrega,
        // Campo en pantalla: se abre si el correo no se dictó bien; el servidor valida (RN-03.15).
        solicitarCorreo: (motivo) => leerCorreoValido(() => solicitarCorreo(motivo).then((c) => c ?? ""), () => undefined),
      };
      return {
        ejecutar: (name, args) => ejecutarTool(deps, name, args),
        // Forma {lineas, totales} con imagen_url por línea (RN-04.10); sin existencias (RN-06.12).
        ver: async () => {
          const [c, imgs] = await Promise.all([verCotizacion(deps), imagenesCache()]);
          return { ...c, lineas: c.lineas.map((l) => ({ ...l, imagen_url: imgs.get(l.sku) ?? null })) };
        },
        guardarCorreo: async (correo) => {
          const valido = correoSchema.safeParse(correo);
          if (!valido.success) return null;
          await deps.cotizaciones.guardarCorreo(conversacionId, valido.data);
          return valido.data;
        },
        guardar: async (m) => {
          await db.insert(mensajes).values({
            conversacionId,
            rol: m.rol,
            contenido: m.contenido ?? null,
            tool: m.tool ?? null,
            datos: m.datos ?? null,
          });
        },
      };
    },
  });
}
