// API del panel. Todo lo registrado aquí exige sesión, salvo las rutas con `config.public` (RN-07.4).
import type { FastifyInstance } from "fastify";
import type { AtributoDef } from "@paula/agent";
import type { CotizacionesAdminRepo, Db, ProductosAdminRepo } from "@paula/db";
import type { Config } from "../../config.js";
import { AdminSessions } from "../../admin/session.js";
import { DEFAULT_ADMIN_SETTINGS, type AdminSettings } from "../../admin/settings.js";
import { authRoutes } from "./auth.js";
import { cotizacionesRoutes } from "./cotizaciones.js";
import { imagenesRoutes, type ImagenesDeps } from "./imagenes.js";
import { productosRoutes } from "./productos.js";

declare module "fastify" {
  interface FastifyContextConfig {
    /** Ruta del panel accesible sin sesión. Solo el login. */
    public?: boolean;
  }
}

/** Lo que reciben los módulos de rutas del panel. */
export interface AdminContext {
  db?: Db;
  config?: Config;
  /** Sustituye la base y Storage en las pruebas. */
  imagenes?: ImagenesDeps;
  /** Por defecto se crea sobre `db`; inyectable en pruebas. */
  productos?: ProductosAdminRepo;
  /** Por defecto se crea sobre `db`; inyectable en pruebas. */
  cotizaciones?: CotizacionesAdminRepo;
  /** Fecha YYYY-MM-DD en la zona horaria de la instancia; inyectable en pruebas. */
  hoy?: () => string;
  /** Atributos declarados por el paquete (RN-08.14) y módulo de códigos alternos (RN-08.17). */
  atributos?: AtributoDef[];
  codigosAlternos?: boolean;
}

export interface AdminOptions extends AdminContext {
  passwordHash: string;
  sessionSecret: string;
  getSettings?: () => AdminSettings | Promise<AdminSettings>;
  now?: () => number;
}

export function adminRoutes(opts: AdminOptions) {
  return async (app: FastifyInstance): Promise<void> => {
    const sessions = new AdminSessions(opts.sessionSecret, opts.now);
    const getSettings = opts.getSettings ?? (() => DEFAULT_ADMIN_SETTINGS);
    const context: AdminContext = {
      db: opts.db,
      config: opts.config,
      imagenes: opts.imagenes,
      productos: opts.productos,
      cotizaciones: opts.cotizaciones,
      hoy: opts.hoy,
      atributos: opts.atributos,
      codigosAlternos: opts.codigosAlternos,
    };

    app.addHook("onRequest", async (req, reply) => {
      if (req.routeOptions.config.public) return;
      if (!sessions.isValid(req.headers.cookie)) {
        return reply.code(401).send({ error: "no_autorizado", mensaje: "Inicia sesión para continuar." });
      }
    });
    // Con manejador propio, el hook también cubre las rutas inexistentes bajo /api/admin.
    app.setNotFoundHandler(async (_req, reply) => reply.code(404).send({ error: "no_encontrado" }));

    app.register(authRoutes({ passwordHash: opts.passwordHash, sessions, getSettings, now: opts.now }));
    app.register(productosRoutes(context));
    app.register(imagenesRoutes(context));
    app.register(cotizacionesRoutes(context));
  };
}
