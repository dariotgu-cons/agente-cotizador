// CA-08.8: con VOICE_PROVIDER=gemini (por defecto) se obtiene el proveedor Gemini; otro valor falla.
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.js";
import { createVoiceProvider } from "./provider.js";

const base = { apiKey: "k", model: "m", systemPrompt: "p", declarations: [] };
const env = { DATABASE_URL: "x", SUPABASE_URL: "x", SUPABASE_SERVICE_ROLE_KEY: "x", GEMINI_API_KEY: "x", GEMINI_LIVE_MODEL: "x", GEMINI_TEXT_MODEL: "x", ADMIN_PASSWORD_HASH: "x", SESSION_SECRET: "x", PUBLIC_BASE_URL: "x" };

describe("VoiceProvider (RN-08.13)", () => {
  it("usa gemini por defecto", () => {
    expect(loadConfig(env).VOICE_PROVIDER).toBe("gemini");
    expect(typeof createVoiceProvider(base).connect).toBe("function");
    expect(typeof createVoiceProvider({ ...base, provider: "gemini" }).connect).toBe("function");
  });
  it("rechaza un proveedor desconocido", () => {
    expect(() => createVoiceProvider({ ...base, provider: "otro" })).toThrow(/VOICE_PROVIDER/);
    expect(() => loadConfig({ ...env, VOICE_PROVIDER: "otro" })).toThrow();
  });
});
