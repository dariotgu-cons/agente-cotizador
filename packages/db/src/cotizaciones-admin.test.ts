// Forma del SQL y mapeo de filas del panel de cotizaciones (RN-07.12 a RN-07.14), sin base de datos:
// el driver proxy de Drizzle entrega cada consulta a una función en lugar de ejecutarla.
import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";
import type { Db } from "./client.js";
import { createCotizacionesAdminRepo } from "./cotizaciones-admin.js";

function falso(respuestas: unknown[][][]) {
  const consultas: { sql: string; params: unknown[] }[] = [];
  const db = drizzle(async (sql, params) => {
    consultas.push({ sql, params });
    return { rows: respuestas[consultas.length - 1] ?? [] };
  });
  return { repo: createCotizacionesAdminRepo(db as unknown as Db), consultas };
}

describe("consultas del panel de cotizaciones", () => {
  it("la lista excluye borradores y ordena de la más reciente a la más antigua (RN-07.12, RN-04.8)", async () => {
    const { repo, consultas } = falso([
      [["COT-2026-0001", "2026-12-13 10:00:00+00", "Ana", null, "110.18", "enviada", "2026-12-28", "USD", true]],
    ]);
    expect(await repo.listar()).toEqual([
      {
        folio: "COT-2026-0001", fecha: "2026-12-13T10:00:00.000Z", cliente: "Ana", empresa: null, total: "110.18",
        estado: "enviada", vigente_hasta: "2026-12-28", moneda: "USD", sujeto_disponibilidad: true,
      },
    ]);
    const { sql, params } = consultas[0]!;
    expect(sql).toContain('left join "clientes"');
    expect(sql).toContain('"cotizaciones"."estado" <> $1');
    expect(sql).toContain('order by "cotizaciones"."finalizada_en" desc');
    expect(sql).toMatch(/exists \(select 1 from "cotizacion_items"[\s\S]*"cotizacion_items"\."cotizacion_id" = "cotizaciones"\."id"/);
    expect(params).toEqual(["borrador"]);
  });

  it("el detalle de un folio inexistente hace una sola consulta", async () => {
    const { repo, consultas } = falso([[]]);
    expect(await repo.obtener("COT-2026-0009")).toBeNull();
    expect(consultas).toHaveLength(1);
  });

  it("aceptar solo actualiza una cotización enviada y vigente (RN-07.14)", async () => {
    const { repo, consultas } = falso([[["id-1"]]]);
    expect(await repo.aceptar("COT-2026-0001", "2026-12-13")).toBe(true);
    const { sql, params } = consultas[0]!;
    expect(sql).toMatch(/^update "cotizaciones" set "estado" = \$1 where/);
    expect(sql).toContain('"cotizaciones"."vigente_hasta" is null or "cotizaciones"."vigente_hasta" >= $');
    expect(params).toEqual(["aceptada", "COT-2026-0001", "enviada", "2026-12-13"]);
    expect(await falso([[]]).repo.aceptar("COT-2026-0001", "2026-12-13")).toBe(false);
  });
});
