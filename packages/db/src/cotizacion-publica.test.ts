// Forma del SQL de la página pública (SPEC-05 RN-05.2, RN-05.10), sin base de datos.
import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";
import type { Db } from "./client.js";
import { createCotizacionPublicaRepo } from "./cotizacion-publica.js";

function falso(respuestas: unknown[][][]) {
  const consultas: { sql: string; params: unknown[] }[] = [];
  const db = drizzle(async (sql, params) => {
    consultas.push({ sql, params });
    return { rows: respuestas[consultas.length - 1] ?? [] };
  });
  return { repo: createCotizacionPublicaRepo(db as unknown as Db), consultas };
}

describe("consultas de la página pública", () => {
  it("busca por token y excluye borradores (RN-05.2)", async () => {
    const { repo, consultas } = falso([[]]);
    expect(await repo.obtener("tok")).toBeNull();
    expect(consultas).toHaveLength(1);
    expect(consultas[0]!.sql).toContain('"cotizaciones"."token_publico" = $1');
    expect(consultas[0]!.sql).toContain('"cotizaciones"."estado" <> $2');
    expect(consultas[0]!.params).toEqual(["tok", "borrador"]);
  });

  it("mapea cabecera y líneas sin leer existencias ni la conversación (RN-05.10, RN-06.12)", async () => {
    const { repo, consultas } = falso([
      [["uuid", "COT-2026-0001", "2026-12-13 10:00:00+00", "enviada", "2026-12-28", "Ana", null, null, "97.50", "12.68", "0.1300", "MXN", "ISV", "110.18"]],
      [["CEM-001", "Cemento", "saco", "10.00", "9.75", "0.0000", "0.00", "97.50", false, null, "Cemento y concreto"]],
    ]);
    const c = await repo.obtener("tok");
    expect(c).toMatchObject({ folio: "COT-2026-0001", fecha: "2026-12-13T10:00:00.000Z", cliente: "Ana", total: "110.18", moneda: "MXN", impuesto_nombre: "ISV" });
    expect(c).not.toHaveProperty("id");
    expect(c!.lineas).toEqual([
      {
        sku: "CEM-001", nombre: "Cemento", unidad: "saco", cantidad: "10.00", precio_unitario: "9.75", pct_descuento: "0.0000",
        descuento: "0.00", neto: "97.50", sujeto_disponibilidad: false, imagen_url: null, categoria: "Cemento y concreto",
      },
    ]);
    for (const q of consultas) expect(q.sql).not.toMatch(/existencia|mensajes|conversacion_id/);
  });

  it("datos de contacto desde configuracion, con los valores por defecto de SPEC-05", async () => {
    const { repo } = falso([[["nombre_empresa", "Otra", "2026-12-13 10:00:00+00"]]]);
    expect(await repo.empresa()).toEqual({
      nombre: "Otra",
      telefono: "+503 2200-0000",
      correo: "ventas.materialeshorizonte@yopmail.com",
    });
  });
});
