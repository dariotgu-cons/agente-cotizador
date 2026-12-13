import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.js";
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

const runtime = createProductionRuntime(config);
const app = buildApp({
  logger: true,
  createBridge: runtime.createBridge,
  getLimits: runtime.getSessionLimits,
  admin: {
    passwordHash: config.ADMIN_PASSWORD_HASH,
    sessionSecret: config.SESSION_SECRET,
    getSettings: runtime.getAdminSettings,
    db: runtime.db,
    config,
  },
});
await app.listen({ port: config.PORT, host: "0.0.0.0" });
