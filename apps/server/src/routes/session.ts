import type { FastifyInstance } from "fastify";
import { MARCA_POR_DEFECTO, type Marca } from "../marca.js";
import type { SessionStore } from "../voice/sessions.js";
import { limitMessage } from "../voice/protocol.js";

export function sessionRoutes(store: SessionStore, getMarca: () => Promise<Marca> = async () => MARCA_POR_DEFECTO) {
  return async (app: FastifyInstance): Promise<void> => {
    app.post("/session", async (req, reply) => {
      const token = await store.create(req.ip);
      if (!token) {
        const { agente_nombre } = await getMarca().catch(() => MARCA_POR_DEFECTO);
        return reply.code(429).send({ error: "limite_sesiones", mensaje: limitMessage(agente_nombre) });
      }
      return { token };
    });
  };
}
