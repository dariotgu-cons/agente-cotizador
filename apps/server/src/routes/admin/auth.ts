import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { LoginLimiter } from "../../admin/login-limiter.js";
import { verifyPassword } from "../../admin/password.js";
import { clearedSessionCookie, sessionCookie, type AdminSessions } from "../../admin/session.js";
import type { AdminSettings } from "../../admin/settings.js";

const loginBody = z.object({
  password: z.string({ error: "Escribe la contraseña." }).min(1, "Escribe la contraseña.").max(200, "Contraseña demasiado larga."),
});

/**
 * IP para el bloqueo: la última de X-Forwarded-For, que es la que agrega el proxy (Railway o el túnel).
 * `req.ip` toma la primera, que el propio cliente puede inventar para evadir RN-07.3.
 */
const clientIp = (req: FastifyRequest) => req.ips?.[1] ?? req.ip;

export function authRoutes(deps: {
  passwordHash: string;
  sessions: AdminSessions;
  getSettings: () => AdminSettings | Promise<AdminSettings>;
  now?: () => number;
}) {
  return async (app: FastifyInstance): Promise<void> => {
    const limiter = new LoginLimiter(deps.now);

    app.post("/login", { config: { public: true } }, async (req, reply) => {
      const body = loginBody.safeParse(req.body ?? {});
      if (!body.success) {
        return reply.code(422).send({ errores: { password: body.error.issues[0]?.message ?? "Dato inválido." } });
      }
      const settings = await deps.getSettings();
      const ip = clientIp(req);
      if (!limiter.tryAcquire(ip, settings.max_intentos_login, settings.bloqueo_minutos * 60_000)) {
        const mensaje = `Demasiados intentos fallidos. Espera ${settings.bloqueo_minutos} minutos e inténtalo de nuevo.`;
        return reply.code(429).send({ errores: { password: mensaje } });
      }
      if (!(await verifyPassword(body.data.password, deps.passwordHash))) {
        return reply.code(401).send({ errores: { password: "Contraseña incorrecta." } });
      }
      limiter.reset(ip);
      const ttlSeconds = Math.round(settings.sesion_horas * 3600);
      reply.header("set-cookie", sessionCookie(deps.sessions.create(ttlSeconds * 1000), ttlSeconds));
      return { ok: true };
    });

    app.post("/logout", async (req, reply) => {
      deps.sessions.destroy(req.headers.cookie);
      reply.header("set-cookie", clearedSessionCookie());
      return { ok: true };
    });
  };
}
