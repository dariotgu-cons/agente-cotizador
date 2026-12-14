import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCotizacionPublicaRepo } from "@paula/db";
import { cargarVertical } from "@paula/vertical";
import { cargarConfig } from "@paula/agent";
import { buildApp } from "./app.js";
import { marcaDeConfig } from "./marca.js";
import { ConfigError, loadConfig } from "./config.js";
import { createProductionRuntime } from "./voice/live-runtime.js";

// pnpm corre el servidor con cwd en apps/server: carga el .env de la raíz del repo.
// loadEnvFile no pisa variables ya definidas (Railway las inyecta directo).
const rootEnv = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

let config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

// RN-08.1: paquete de industria inválido detiene el arranque con un error claro
let vertical;
try {
  vertical = cargarVertical(config.VERTICAL);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

// la web compilada (pnpm build); en desarrollo la sirve Vite en otro puerto
const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
const webRoot = existsSync(join(webDist, "index.html")) ? webDist : undefined;
if (!webRoot && process.env.NODE_ENV === "production") {
  console.error("No se encontró apps/web/dist. Ejecuta pnpm build antes de arrancar.");
  process.exit(1);
}

const runtime = createProductionRuntime(config);
const app = buildApp({
  logger: true,
  webRoot,
  getMarca: async () => marcaDeConfig(await cargarConfig(runtime.db)),
  createBridge: runtime.createBridge,
  getLimits: runtime.getSessionLimits,
  publica: { repo: createCotizacionPublicaRepo(runtime.db) },
  admin: {
    passwordHash: config.ADMIN_PASSWORD_HASH,
    sessionSecret: config.SESSION_SECRET,
    getSettings: runtime.getAdminSettings,
    db: runtime.db,
    config,
    atributos: vertical.config.catalogo.atributos,
    codigosAlternos: vertical.config.modulos.codigos_alternos,
  },
});
await app.listen({ port: config.PORT, host: "0.0.0.0" });
