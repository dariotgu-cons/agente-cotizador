import { describe, it, expect } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";
import { seedConfiguracion } from "../seed/configuracion.js";

describe("seed de configuracion", () => {
  it("RN-03.13: inserta solo las claves que faltan; no pisa los valores ajustados", async () => {
    const queries: { sql: string; params: unknown[] }[] = [];
    const db = drizzle(async (sql, params) => {
      queries.push({ sql, params });
      return { rows: [] };
    });

    await seedConfiguracion(db, { sesiones_por_ip_hora: "5", sesiones_simultaneas: "3" });

    expect(queries.map((q) => q.params)).toEqual([["sesiones_por_ip_hora", "5"], ["sesiones_simultaneas", "3"]]);
    for (const q of queries) {
      expect(q.sql).toMatch(/^insert into "configuracion"/);
      expect(q.sql).toMatch(/on conflict \("clave"\) do nothing$/);
    }
  });
});
