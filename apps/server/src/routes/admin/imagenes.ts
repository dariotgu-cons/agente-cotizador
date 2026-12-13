// Imágenes de producto del panel (T-3.3). Las rutas heredan la sesión obligatoria de index.ts.
import type { FastifyInstance } from "fastify";
import type { AdminContext } from "./index.js";

export function imagenesRoutes(_context: AdminContext) {
  return async (_app: FastifyInstance): Promise<void> => {};
}
