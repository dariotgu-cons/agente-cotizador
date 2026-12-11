import Fastify from "fastify";

const app = Fastify({ logger: true });

app.get("/", async (_req, reply) => {
  return reply
    .type("text/html; charset=utf-8")
    .send(
      '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">' +
        "<title>Paula</title></head><body><h1>Paula — en construcción</h1></body></html>",
    );
});

const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: "0.0.0.0" });
