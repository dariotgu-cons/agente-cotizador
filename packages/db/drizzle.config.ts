import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL_DIRECT;
if (!url) {
  throw new Error(
    "Falta DATABASE_URL_DIRECT: define la conexión directa de Supabase (no el pooler) para drizzle-kit.",
  );
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  dbCredentials: { url },
});
