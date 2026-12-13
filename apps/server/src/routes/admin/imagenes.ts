// Imágenes de producto del panel (T-3.3, RN-07.17). Las rutas heredan la sesión obligatoria de index.ts.
import multipart from "@fastify/multipart";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { cargarConfig, createImagenRepo } from "@paula/agent";
import type { Db } from "@paula/db";
import type { Config } from "../../config.js";
import { convertirAWebp } from "../../admin/imagen.js";
import { createSupabaseStorage, type ImagenStorage } from "../../admin/storage.js";
import type { AdminContext } from "./index.js";

export interface ImagenesDeps {
  maxMb: () => Promise<number>;
  existe: (sku: string) => Promise<boolean>;
  guardarUrl: (sku: string, url: string | null) => Promise<void>;
  storage: ImagenStorage;
}

const MAX_MB_DEFECTO = 2; // SPEC-07, `max_imagen_mb`

const params = z.object({ sku: z.string().regex(/^[A-Z]{3}-\d{3}$/) });

function produccion(db: Db, config: Config): ImagenesDeps {
  return {
    maxMb: async () => {
      const n = Number((await cargarConfig(db)).max_imagen_mb);
      return Number.isFinite(n) && n > 0 ? n : MAX_MB_DEFECTO;
    },
    ...createImagenRepo(db),
    storage: createSupabaseStorage({ url: config.SUPABASE_URL, serviceKey: config.SUPABASE_SERVICE_ROLE_KEY }),
  };
}

const rechazar = (reply: FastifyReply, mensaje: string, codigo = 422) => reply.code(codigo).send({ errores: { imagen: mensaje } });

export function imagenesRoutes(context: AdminContext) {
  return async (app: FastifyInstance): Promise<void> => {
    const deps = context.imagenes ?? (context.db && context.config ? produccion(context.db, context.config) : undefined);
    if (!deps) return;
    await app.register(multipart);

    /** SKU válido y existente; si no, responde y devuelve `null`. */
    async function buscarSku(raw: unknown, reply: FastifyReply): Promise<string | null> {
      const p = params.safeParse(raw);
      if (!p.success) {
        reply.code(422).send({ errores: { sku: "SKU con formato inválido." } });
        return null;
      }
      if (!(await deps!.existe(p.data.sku))) {
        reply.code(404).send({ error: "no_encontrado", mensaje: "El producto no existe." });
        return null;
      }
      return p.data.sku;
    }

    app.put("/productos/:sku/imagen", async (req, reply) => {
      const sku = await buscarSku(req.params, reply);
      if (!sku) return reply;
      const sinArchivo = "Adjunta la imagen en el campo «imagen».";
      if (!req.isMultipart()) return rechazar(reply, sinArchivo);
      const maxMb = await deps.maxMb();
      let original: Buffer;
      try {
        const parte = await req.file({ limits: { fileSize: Math.floor(maxMb * 1024 * 1024), files: 1, fields: 0 } });
        if (!parte) return rechazar(reply, sinArchivo);
        original = await parte.toBuffer();
        if (parte.fieldname !== "imagen") return rechazar(reply, sinArchivo);
      } catch (err) {
        const grande = (err as { code?: string }).code === "FST_REQ_FILE_TOO_LARGE";
        return rechazar(reply, grande ? `La imagen pesa más de ${maxMb} MB.` : "No se pudo leer el archivo.");
      }
      const webp = await convertirAWebp(original);
      if (!webp) return rechazar(reply, "Sube una imagen JPG, PNG o WebP válida.");
      let url: string;
      try {
        // La versión evita que el navegador siga mostrando la imagen reemplazada.
        url = `${await deps.storage.subir(`${sku}.webp`, webp)}?v=${Date.now()}`;
      } catch (err) {
        req.log.error(err);
        return rechazar(reply, "No se pudo guardar la imagen. Inténtalo de nuevo.", 502);
      }
      await deps.guardarUrl(sku, url);
      return { sku, imagen_url: url };
    });

    app.delete("/productos/:sku/imagen", async (req, reply) => {
      const sku = await buscarSku(req.params, reply);
      if (!sku) return reply;
      try {
        await deps.storage.borrar(`${sku}.webp`);
      } catch (err) {
        req.log.error(err);
        return rechazar(reply, "No se pudo quitar la imagen. Inténtalo de nuevo.", 502);
      }
      await deps.guardarUrl(sku, null);
      return { sku, imagen_url: null };
    });
  };
}
