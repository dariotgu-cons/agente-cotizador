import { buildApp } from "./app.js";
import { ConfigError, loadConfig } from "./config.js";
import { createProductionRuntime } from "./voice/live-runtime.js";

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
const app = buildApp({ logger: true, createBridge: runtime.createBridge, getLimits: runtime.getSessionLimits });
await app.listen({ port: config.PORT, host: "0.0.0.0" });
