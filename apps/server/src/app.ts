import Fastify from "fastify";
import { adminRoutes, type AdminOptions } from "./routes/admin/index.js";
import { cotizacionPublicaRoutes, type PublicaOptions } from "./routes/cotizacion-publica.js";
import { healthRoutes } from "./routes/health.js";
import { sessionRoutes } from "./routes/session.js";
import { esc, MARCA_POR_DEFECTO, type Marca } from "./marca.js";
import { webRoutes } from "./routes/web.js";
import { wsRoutes } from "./voice/ws-handler.js";
import { SessionStore, type SessionLimits } from "./voice/sessions.js";
import type { BridgeFactory } from "./voice/protocol.js";

export function buildApp(
  opts: {
    logger?: boolean;
    sessions?: SessionStore;
    getLimits?: () => SessionLimits | Promise<SessionLimits>;
    createBridge?: BridgeFactory;
    admin?: AdminOptions;
    /** Página pública `/c/:token` (SPEC-05). */
    publica?: PublicaOptions;
    /** Carpeta de la web compilada. Sin ella (desarrollo) la web la sirve Vite. */
    webRoot?: string;
    /** Marca de la instancia para inyectar en el HTML (RN-08.12). */
    getMarca?: () => Promise<Marca>;
  } = {},
) {
  // Detrás de Railway o del túnel, la IP real del cliente viene en X-Forwarded-For (RN-03.13 cuenta por IP).
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: true });
  const sessions = opts.sessions ?? new SessionStore(opts.getLimits);
  app.register(healthRoutes);
  if (opts.admin) app.register(adminRoutes(opts.admin), { prefix: "/api/admin" });
  if (opts.publica) app.register(cotizacionPublicaRoutes(opts.publica));
  app.register(sessionRoutes(sessions, opts.getMarca));
  app.register(wsRoutes(sessions, opts.createBridge));
  if (opts.webRoot) app.register(webRoutes(opts.webRoot, opts.getMarca));
  else {
    app.get("/", async (_req, reply) => {
      const { agente_nombre } = await (opts.getMarca ?? (async () => MARCA_POR_DEFECTO))().catch(() => MARCA_POR_DEFECTO);
      return reply
        .type("text/html; charset=utf-8")
        .send(
          '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
            '<meta name="viewport" content="width=device-width, initial-scale=1">' +
            `<title>${esc(agente_nombre)}</title></head><body><h1>${esc(agente_nombre)} — en construcción</h1></body></html>`,
        );
    });
  }
  return app;
}
