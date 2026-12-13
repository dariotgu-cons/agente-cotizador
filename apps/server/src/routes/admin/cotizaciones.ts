// Cotizaciones del panel (T-3.5). Las rutas heredan la sesión obligatoria de index.ts.
import type { FastifyInstance } from "fastify";
import type { AdminContext } from "./index.js";

export function cotizacionesRoutes(_context: AdminContext) {
  return async (_app: FastifyInstance): Promise<void> => {};
}
