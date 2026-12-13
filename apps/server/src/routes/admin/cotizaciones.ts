// Cotizaciones del panel (T-3.5). Las rutas heredan la sesión obligatoria de index.ts.
// SPEC-07 RN-07.12 a RN-07.14. `vencida` se deriva de la fecha, nunca se asigna a mano (RN-02.9).
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { createCotizacionesAdminRepo, type CotizacionAdminResumen, type EstadoEmitida } from "@paula/db";
import type { AdminContext } from "./index.js";
import { nombreEmpresa } from "./productos.js";

/** YYYY-MM-DD en America/El_Salvador, la misma fecha con la que Paula emite. */
const hoyElSalvador = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/El_Salvador" }).format(new Date());

const filtrosSchema = z.object({
  estado: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["enviada", "aceptada", "vencida"]).optional()),
});
const folioSchema = z.string().regex(/^COT-\d{4}-\d{4,}$/);
const cambioSchema = z.strictObject({ estado: z.literal("aceptada") });

const estadoEfectivo = (c: Pick<CotizacionAdminResumen, "estado" | "vigente_hasta">, hoy: string): EstadoEmitida =>
  c.estado === "enviada" && c.vigente_hasta && c.vigente_hasta < hoy ? "vencida" : c.estado;

const invalido = (reply: FastifyReply, mensaje: string) => reply.code(422).send({ errores: { estado: mensaje } });
const noEncontrado = (reply: FastifyReply) => reply.code(404).send({ error: "no_encontrado" });
const VENCIDA = "La cotización ya venció y no se puede aceptar.";

type ConFolio = { Params: { folio: string } };

export function cotizacionesRoutes(context: AdminContext) {
  return async (app: FastifyInstance): Promise<void> => {
    const repo = context.cotizaciones ?? (context.db ? createCotizacionesAdminRepo(context.db) : undefined);
    if (!repo) return; // sin base de datos no hay cotizaciones
    const hoy = context.hoy ?? hoyElSalvador;

    /** Vista del detalle: el token solo sale dentro del enlace a la página pública (SPEC-05). */
    async function detalle(folio: string) {
      const c = folioSchema.safeParse(folio).success ? await repo!.obtener(folio) : null;
      if (!c) return null;
      const { token_publico, ...resto } = c;
      const base = (context.config?.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
      return { ...resto, estado: estadoEfectivo(c, hoy()), url_publica: `${base}/c/${token_publico}` };
    }

    app.get("/cotizaciones", async (req, reply) => {
      const filtros = filtrosSchema.safeParse(req.query);
      if (!filtros.success) return invalido(reply, "Estado no válido.");
      const [todas, nombre_empresa] = await Promise.all([repo.listar(), nombreEmpresa(context)]);
      const fecha = hoy();
      const cotizaciones = todas
        .map((c) => ({ ...c, estado: estadoEfectivo(c, fecha) }))
        .filter((c) => !filtros.data.estado || c.estado === filtros.data.estado);
      return { cotizaciones, nombre_empresa };
    });

    app.get<ConFolio>("/cotizaciones/:folio", async (req, reply) => {
      const [cotizacion, nombre_empresa] = await Promise.all([detalle(req.params.folio), nombreEmpresa(context)]);
      return cotizacion ? { cotizacion, nombre_empresa } : noEncontrado(reply);
    });

    app.patch<ConFolio>("/cotizaciones/:folio", async (req, reply) => {
      const actual = await detalle(req.params.folio);
      if (!actual) return noEncontrado(reply);
      if (!cambioSchema.safeParse(req.body).success) return invalido(reply, "Solo se puede marcar como aceptada.");
      if (actual.estado === "aceptada") return { cotizacion: actual };
      if (actual.estado === "vencida") return invalido(reply, VENCIDA);
      await repo.aceptar(actual.folio, hoy());
      const cotizacion = await detalle(actual.folio);
      return cotizacion?.estado === "aceptada" ? { cotizacion } : invalido(reply, VENCIDA);
    });
  };
}
