import type { FastifyInstance } from "fastify";
import type { SessionStore } from "../voice/sessions.js";
import { LIMIT_MESSAGE } from "../voice/protocol.js";

export function sessionRoutes(store: SessionStore) {
  return async (app: FastifyInstance): Promise<void> => {
    app.post("/session", async (req, reply) => {
      const token = await store.create(req.ip);
      if (!token) return reply.code(429).send({ error: "limite_sesiones", mensaje: LIMIT_MESSAGE });
      return { token };
    });
  };
}
