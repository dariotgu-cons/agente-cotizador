// Página pública `/c/:token` (SPEC-05). Sin sesión: el token aleatorio es la protección (RN-05.1).
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { CotizacionPublicaRepo } from "@paula/db";
import { hoyElSalvador } from "../cotizacion/estado.js";
import { PAGINA_ERROR, PAGINA_NO_ENCONTRADA, renderPagina } from "../cotizacion/pagina.js";
import { vistaCotizacion } from "../cotizacion/vista.js";

export interface PublicaOptions {
  repo: CotizacionPublicaRepo;
  /** Fecha YYYY-MM-DD de El Salvador; inyectable en pruebas. */
  hoy?: () => string;
}

/** 16 bytes en base64url (RN-04.6). */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

function html(reply: FastifyReply, codigo: number, cuerpo: string) {
  return reply
    .code(codigo)
    .headers({
      "cache-control": "no-store", // el estado cambia al aceptar o vencer (CA-05.9)
      "x-robots-tag": "noindex",
      "referrer-policy": "no-referrer", // el token va en la URL: que no salga hacia las imágenes
    })
    .type("text/html; charset=utf-8")
    .send(cuerpo);
}

export function cotizacionPublicaRoutes({ repo, hoy = hoyElSalvador }: PublicaOptions) {
  return async (app: FastifyInstance): Promise<void> => {
    // El error por defecto de Fastify mostraría la consulta, con el token, a quien abre la página.
    app.setErrorHandler(async (err, req, reply) => {
      req.log.error(err);
      return html(reply, 500, PAGINA_ERROR);
    });

    app.get<{ Params: { token: string } }>("/c/:token", async (req, reply) => {
      const token = tokenSchema.safeParse(req.params.token);
      const cotizacion = token.success ? await repo.obtener(token.data) : null;
      if (!cotizacion) return html(reply, 404, PAGINA_NO_ENCONTRADA);
      const vista = vistaCotizacion(cotizacion, await repo.empresa(), hoy());
      return html(reply, 200, renderPagina(vista, `/c/${token.data}`));
    });

    app.get("/c/*", async (_req, reply) => html(reply, 404, PAGINA_NO_ENCONTRADA));
  };
}
