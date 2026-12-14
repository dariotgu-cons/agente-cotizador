// Cotizaciones del panel (T-3.5). Las rutas heredan la sesión obligatoria de index.ts.
// SPEC-07 RN-07.12 a RN-07.14. `vencida` se deriva de la fecha, nunca se asigna a mano (RN-02.9).
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { createCotizacionesAdminRepo } from "@paula/db";
import { fechaEnZona } from "@paula/agent";
import { estadoEfectivo } from "../../cotizacion/estado.js";
import type { AdminContext } from "./index.js";
import { nombreEmpresa, regionConfig } from "./productos.js";

const filtrosSchema = z.object({
  estado: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["enviada", "aceptada", "vencida"]).optional()),
});
const folioSchema = z.string().regex(/^COT-\d{4}-\d{4,}$/);
const cambioSchema = z.strictObject({ estado: z.literal("aceptada") });

const invalido = (reply: FastifyReply, mensaje: string) => reply.code(422).send({ errores: { estado: mensaje } });
const noEncontrado = (reply: FastifyReply) => reply.code(404).send({ error: "no_encontrado" });
const VENCIDA = "La cotización ya venció y no se puede aceptar.";

type ConFolio = { Params: { folio: string } };

export function cotizacionesRoutes(context: AdminContext) {
  return async (app: FastifyInstance): Promise<void> => {
    const repo = context.cotizaciones ?? (context.db ? createCotizacionesAdminRepo(context.db) : undefined);
    if (!repo) return; // sin base de datos no hay cotizaciones
    /** Fecha de negocio en la zona horaria de la instancia (RN-10.7). */
    const hoy = async () => (context.hoy ? context.hoy() : fechaEnZona((await regionConfig(context)).zona_horaria));

    /** Vista del detalle: el token solo sale dentro del enlace a la página pública (SPEC-05). */
    async function detalle(folio: string) {
      const c = folioSchema.safeParse(folio).success ? await repo!.obtener(folio) : null;
      if (!c) return null;
      const { token_publico, ...resto } = c;
      const base = (context.config?.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
      return { ...resto, estado: estadoEfectivo(c, await hoy()), url_publica: `${base}/c/${token_publico}` };
    }

    app.get("/cotizaciones", async (req, reply) => {
      const filtros = filtrosSchema.safeParse(req.query);
      if (!filtros.success) return invalido(reply, "Estado no válido.");
      const [todas, nombre_empresa, region] = await Promise.all([repo.listar(), nombreEmpresa(context), regionConfig(context)]);
      const fecha = await hoy();
      const cotizaciones = todas
        .map((c) => ({ ...c, estado: estadoEfectivo(c, fecha) }))
        .filter((c) => !filtros.data.estado || c.estado === filtros.data.estado);
      return { cotizaciones, nombre_empresa, ...region };
    });

    app.get<ConFolio>("/cotizaciones/:folio", async (req, reply) => {
      const [cotizacion, nombre_empresa, region] = await Promise.all([detalle(req.params.folio), nombreEmpresa(context), regionConfig(context)]);
      return cotizacion ? { cotizacion, nombre_empresa, ...region } : noEncontrado(reply);
    });

    app.patch<ConFolio>("/cotizaciones/:folio", async (req, reply) => {
      const actual = await detalle(req.params.folio);
      if (!actual) return noEncontrado(reply);
      if (!cambioSchema.safeParse(req.body).success) return invalido(reply, "Solo se puede marcar como aceptada.");
      if (actual.estado === "aceptada") return { cotizacion: actual };
      if (actual.estado === "vencida") return invalido(reply, VENCIDA);
      await repo.aceptar(actual.folio, await hoy());
      const cotizacion = await detalle(actual.folio);
      return cotizacion?.estado === "aceptada" ? { cotizacion } : invalido(reply, VENCIDA);
    });
  };
}
