// T-2.6: cada consulta con parámetros cuesta 2 viajes a la base (se describe antes de ejecutar).
// Las lecturas de cada turno de voz deben ir sin parámetros.
import { drizzle } from "drizzle-orm/postgres-js";
import type { Db } from "@paula/db";
import { describe, expect, it } from "vitest";
import { createCatalogoRepo, createCotizacionRepo } from "../src/repos-drizzle.js";

function baseFalsa() {
  const consultas: { sql: string; params: unknown[] }[] = [];
  const client = {
    options: { parsers: {}, serializers: {} },
    unsafe(sql: string, params: unknown[] = []) {
      consultas.push({ sql, params });
      const filas = Promise.resolve([]) as Promise<unknown[]> & { values: () => Promise<unknown[]> };
      filas.values = () => Promise.resolve([]);
      return filas;
    },
  };
  return { db: drizzle(client as never) as unknown as Db, consultas };
}

const UUID = "3f2b8c1a-9d4e-4f6a-8b7c-1a2b3c4d5e6f";

describe("viajes a la base en el turno de voz (T-2.6)", () => {
  it("listar el catálogo no envía parámetros", async () => {
    const f = baseFalsa();
    await createCatalogoRepo(f.db).listarActivos();
    expect(f.consultas).toHaveLength(1);
    expect(f.consultas[0]!.params).toEqual([]);
  });

  it("leer el borrador no envía parámetros", async () => {
    const f = baseFalsa();
    await createCotizacionRepo(f.db, { iva_pct: "0.13", hoy: () => "2026-12-13" }).obtenerBorrador(UUID);
    expect(f.consultas).toHaveLength(1);
    expect(f.consultas[0]!.params).toEqual([]);
    expect(f.consultas[0]!.sql).toContain(`'${UUID}'`);
  });

  it("rechaza un id de conversación que no es uuid (regla dura 5)", async () => {
    const f = baseFalsa();
    const repo = createCotizacionRepo(f.db, { iva_pct: "0.13", hoy: () => "2026-12-13" });
    await expect(repo.obtenerBorrador("x' or '1'='1")).rejects.toThrow();
    expect(f.consultas).toEqual([]);
  });
});
