// En producción un solo servicio: el servidor entrega la web compilada (apps/web/dist), DEC-03.
import { readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import type { FastifyInstance, FastifyReply } from "fastify";
import fastifyStatic from "@fastify/static";
import { inyectarMarca, MARCA_POR_DEFECTO, type Marca } from "../marca.js";

/** `getMarca` lee la marca de `configuracion` (RN-08.12); sin ella se usan los valores por defecto. */
export function webRoutes(root: string, getMarca: () => Promise<Marca> = async () => MARCA_POR_DEFECTO) {
  return async (app: FastifyInstance): Promise<void> => {
    // las páginas con placeholders no se entregan crudas: se redirige a la ruta con la marca inyectada
    app.addHook("onRequest", async (req, reply) => {
      const ruta = req.url.split("?")[0];
      if (ruta === "/index.html") return reply.redirect("/");
      if (ruta === "/admin.html") return reply.redirect("/admin");
    });
    await app.register(fastifyStatic, {
      root,
      // una ruta por archivo: un comodín `/*` se tragaría las rutas inexistentes de /api/admin (RN-07.4)
      wildcard: false,
      index: false, // las páginas HTML se sirven abajo, con la marca inyectada
      cacheControl: false,
      setHeaders: (reply, path) => {
        // Vite pone un hash en el nombre de todo lo que va en assets/; lo demás se revalida
        const inmutable = /^assets[\\/]/.test(relative(root, path));
        reply.header("cache-control", inmutable ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
    const pagina = (archivo: string) => async (_req: unknown, reply: FastifyReply) => {
      const marca = await getMarca().catch(() => MARCA_POR_DEFECTO);
      const html = inyectarMarca(await readFile(join(root, archivo), "utf8"), marca);
      return reply.type("text/html; charset=utf-8").header("cache-control", "no-cache").send(html);
    };
    app.get("/", pagina("index.html"));
    // el panel es una sola página (SPEC-07, pantallas); `rutaPanel` hace lo mismo en Vite
    for (const url of ["/admin", "/admin/*"]) app.get(url, pagina("admin.html"));
  };
}
