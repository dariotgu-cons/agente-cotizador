import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";
import { buildApp } from "./app.js";

const full = {
  DATABASE_URL: "x",
  SUPABASE_URL: "x",
  SUPABASE_SERVICE_ROLE_KEY: "x",
  GEMINI_API_KEY: "x",
  GEMINI_LIVE_MODEL: "x",
  GEMINI_TEXT_MODEL: "x",
  ADMIN_PASSWORD_HASH: "x",
  SESSION_SECRET: "x",
  PUBLIC_BASE_URL: "http://localhost:3000",
};

describe("config", () => {
  it("carga con todas las variables", () => {
    expect(loadConfig(full).PORT).toBe(3000);
  });
  it("falla nombrando la variable faltante", () => {
    const { GEMINI_API_KEY: _omit, ...rest } = full;
    expect(() => loadConfig(rest)).toThrow(/GEMINI_API_KEY/);
  });
});

describe("GET /health", () => {
  it("responde ok", async () => {
    const res = await buildApp().inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe("ok");
  });
});
