// Página pública `/c/:token` y su PDF (SPEC-05). Sin sesión: el token aleatorio es la protección (RN-05.1).
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { CotizacionPublicaRepo } from "@paula/db";
import { fechaEnZona } from "@paula/agent";
import { cargarMiniatura } from "../cotizacion/miniatura.js";
import { PAGINA_ERROR, PAGINA_NO_ENCONTRADA, renderPagina } from "../cotizacion/pagina.js";
import { generarPdf, type CargarMiniatura } from "../cotizacion/pdf.js";
import { vistaCotizacion } from "../cotizacion/vista.js";

export interface PublicaOptions {
  repo: CotizacionPublicaRepo;
  /** Fecha YYYY-MM-DD de El Salvador; inyectable en pruebas. */
  hoy?: () => string;
  /** Imagen de cada línea para el PDF; inyectable en pruebas. */
  miniatura?: CargarMiniatura;
}

/** 16 bytes en base64url (RN-04.6). */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

const PRIVACIDAD = {
  "cache-control": "no-store", // el estado cambia al aceptar o vencer (CA-05.9)
  "x-robots-tag": "noindex",
  "referrer-policy": "no-referrer", // el token va en la URL: que no salga hacia las imágenes
};

function html(reply: FastifyReply, codigo: number, cuerpo: string) {
  return reply
    .code(codigo)
    .headers(PRIVACIDAD)
    .type("text/html; charset=utf-8")
    .send(cuerpo);
}

export function cotizacionPublicaRoutes({ repo, hoy, miniatura = cargarMiniatura }: PublicaOptions) {
  return async (app: FastifyInstance): Promise<void> => {
    // El error por defecto de Fastify mostraría la consulta, con el token, a quien abre la página.
    app.setErrorHandler(async (err, req, reply) => {
      req.log.error(err);
      return html(reply, 500, PAGINA_ERROR);
    });

    /** La misma vista para la página y el PDF; null si el token no sirve (RN-05.2). */
    const buscar = async (param: string) => {
      const token = tokenSchema.safeParse(param);
      const cotizacion = token.success ? await repo.obtener(token.data) : null;
      if (!cotizacion) return null;
      const empresa = await repo.empresa();
      const fecha = hoy ? hoy() : fechaEnZona(empresa.zona_horaria);
      return { token: token.data, vista: vistaCotizacion(cotizacion, empresa, fecha) };
    };

    app.get<{ Params: { token: string } }>("/c/:token", async (req, reply) => {
      const c = await buscar(req.params.token);
      if (!c) return html(reply, 404, PAGINA_NO_ENCONTRADA);
      return html(reply, 200, renderPagina(c.vista, `/c/${c.token}`));
    });

    // RN-05.12
    app.get<{ Params: { token: string } }>("/c/:token/pdf", async (req, reply) => {
      const c = await buscar(req.params.token);
      if (!c) return html(reply, 404, PAGINA_NO_ENCONTRADA);
      return reply
        .headers({ ...PRIVACIDAD, "content-disposition": `attachment; filename="${c.vista.folio}.pdf"` })
        .type("application/pdf")
        .send(await generarPdf(c.vista, miniatura));
    });

    app.get("/c/*", async (_req, reply) => html(reply, 404, PAGINA_NO_ENCONTRADA));
  };
}
