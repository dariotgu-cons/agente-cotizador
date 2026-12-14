import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  SUPABASE_URL: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  GEMINI_API_KEY: z.string().min(1),
  GEMINI_LIVE_MODEL: z.string().min(1),
  GEMINI_TEXT_MODEL: z.string().min(1),
  ADMIN_PASSWORD_HASH: z.string().min(1),
  SESSION_SECRET: z.string().min(1),
  PUBLIC_BASE_URL: z.string().min(1),
  VERTICAL: z.string().min(1).default("construccion"),
  VOICE_PROVIDER: z.enum(["gemini"]).default("gemini"),
  PORT: z.coerce.number().int().positive().default(3000),
});

export type Config = z.infer<typeof schema>;

export class ConfigError extends Error {}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    const missing = [...new Set(result.error.issues.map((i) => String(i.path[0])))];
    throw new ConfigError(
      `Faltan o son inválidas variables de entorno obligatorias: ${missing.join(", ")}. Revisa .env.example.`,
    );
  }
  return result.data;
}
