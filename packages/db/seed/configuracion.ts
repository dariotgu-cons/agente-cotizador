import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { configuracion } from "../src/schema.js";

/** Solo agrega las claves que faltan: los valores ya ajustados en la base no se tocan (RN-03.13). */
export async function seedConfiguracion(db: PgDatabase<PgQueryResultHKT, any>, config: Record<string, string>) {
  for (const [clave, valor] of Object.entries(config)) {
    await db.insert(configuracion).values({ clave, valor }).onConflictDoNothing({ target: configuracion.clave });
  }
}
