import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

export function createDb(databaseUrl: string) {
  // DATABASE_URL es el pooler de transacciones de Supabase (6543): no admite prepared statements.
  const sql = postgres(databaseUrl, { max: 10, prepare: false });
  return { db: drizzle(sql, { schema }), sql };
}
export type Db = ReturnType<typeof createDb>["db"];
