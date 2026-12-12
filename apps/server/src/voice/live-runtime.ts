// Cableado de producción del puente: Gemini Live + tools reales + persistencia en `mensajes` (RN-03.19).
import { mensajes, createDb } from "@paula/db";
import {
  buildSystemPrompt, cargarConfig, cargarReglas, createCatalogoRepo, createCotizacionRepo, crearConversacion,
  ejecutarTool, functionDeclarations, leerCorreoValido, verCotizacion, type ToolDeps,
} from "@paula/agent";
import type { Config } from "../config.js";
import { createGeminiConnector, createGeminiLiveBridgeFactory } from "./gemini-live.js";
import { fileMetricsSink } from "./metrics.js";
import type { BridgeFactory } from "./protocol.js";

/** YYYY-MM-DD en America/El_Salvador. */
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/El_Salvador" }).format(new Date());

export function createProductionBridgeFactory(config: Config): BridgeFactory {
  const { db } = createDb(config.DATABASE_URL);
  return createGeminiLiveBridgeFactory({
    onMetrics: fileMetricsSink(),
    connect: async (handle, cb) => {
      const cfg = await cargarConfig(db);
      const connector = createGeminiConnector({
        apiKey: config.GEMINI_API_KEY,
        model: config.GEMINI_LIVE_MODEL,
        systemPrompt: buildSystemPrompt({
          nombre_empresa: cfg.nombre_empresa ?? "Materiales Horizonte",
          max_lineas: Number(cfg.max_lineas ?? 20),
          max_alternativas_agotado: Number(cfg.max_alternativas_agotado ?? 2),
        }),
        declarations: functionDeclarations(),
      });
      return connector(handle, cb);
    },
    createDeps: async ({ solicitarCorreo }) => {
      const cfg = await cargarConfig(db);
      const conversacionId = await crearConversacion(db);
      const iva_pct = cfg.iva_pct ?? "0.13";
      const deps: ToolDeps = {
        conversacionId,
        catalogo: createCatalogoRepo(db),
        productos: createCatalogoRepo(db),
        cotizaciones: createCotizacionRepo(db, { iva_pct, hoy }),
        reglas: () => cargarReglas(db),
        config: {
          iva_pct,
          max_lineas: Number(cfg.max_lineas ?? 20),
          max_alternativas_agotado: Number(cfg.max_alternativas_agotado ?? 2),
          vigencia_dias: Number(cfg.vigencia_dias ?? 15),
          public_base_url: config.PUBLIC_BASE_URL,
        },
        hoy,
        maxResultados: Number(cfg.max_resultados_busqueda ?? 5),
        // El correo lo escribe el cliente en pantalla; el servidor valida (DEC-11).
        solicitarCorreo: (motivo) => leerCorreoValido(() => solicitarCorreo(motivo).then((c) => c ?? ""), () => undefined),
      };
      return {
        ejecutar: (name, args) => ejecutarTool(deps, name, args),
        // Forma {lineas, totales} con imagen_url por línea (RN-04.10); sin existencias (RN-06.12).
        ver: async () => {
          const c = await verCotizacion(deps);
          const imgs = new Map((await deps.catalogo.listarActivos()).map((p) => [p.sku, p.imagen_url]));
          return { ...c, lineas: c.lineas.map((l) => ({ ...l, imagen_url: imgs.get(l.sku) ?? null })) };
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
