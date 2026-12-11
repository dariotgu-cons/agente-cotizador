import Fastify from "fastify";
import { healthRoutes } from "./routes/health.js";

export function buildApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? false });
  app.register(healthRoutes);
  app.get("/", async (_req, reply) => {
    return reply
      .type("text/html; charset=utf-8")
      .send(
        '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width, initial-scale=1">' +
          "<title>Paula</title></head><body><h1>Paula — en construcción</h1></body></html>",
      );
  });
  return app;
}
