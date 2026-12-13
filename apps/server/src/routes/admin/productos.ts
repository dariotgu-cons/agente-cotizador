// Productos, tramos e inventario del panel (T-3.2). Las rutas heredan la sesión obligatoria de index.ts.
import type { FastifyInstance } from "fastify";
import type { AdminContext } from "./index.js";

export function productosRoutes(_context: AdminContext) {
  return async (_app: FastifyInstance): Promise<void> => {};
}
