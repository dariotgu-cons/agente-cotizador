// En producción un solo servicio: el servidor entrega la web compilada (apps/web/dist), DEC-03.
import { relative } from "node:path";
import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";

export function webRoutes(root: string) {
  return async (app: FastifyInstance): Promise<void> => {
    await app.register(fastifyStatic, {
      root,
      // una ruta por archivo: un comodín `/*` se tragaría las rutas inexistentes de /api/admin (RN-07.4)
      wildcard: false,
      cacheControl: false,
      setHeaders: (reply, path) => {
        // Vite pone un hash en el nombre de todo lo que va en assets/; lo demás se revalida
        const inmutable = /^assets[\\/]/.test(relative(root, path));
        reply.header("cache-control", inmutable ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
    // el panel es una sola página (SPEC-07, pantallas); `rutaPanel` hace lo mismo en Vite
    for (const url of ["/admin", "/admin/*"]) app.get(url, (_req, reply) => reply.sendFile("admin.html"));
  };
}
