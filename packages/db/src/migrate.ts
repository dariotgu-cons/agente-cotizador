import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL_DIRECT;
if (!url) {
  throw new Error(
    "Falta DATABASE_URL_DIRECT: define la conexión directa de Supabase (no el pooler) para migrar.",
  );
}
const sql = postgres(url, { max: 1 });
await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
await sql.end();
console.log("Migraciones aplicadas");
