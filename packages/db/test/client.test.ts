import { describe, it, expect } from "vitest";
import { createDb } from "../src/client.js";

describe("cliente db (pooler de transacciones)", () => {
  it("postgres-js se crea con prepare: false", async () => {
    const { sql } = createDb("postgres://u:p@localhost:6543/postgres");
    expect((sql.options as any).prepare).toBe(false);
    await sql.end({ timeout: 0 });
  });
});
