import { cargarVertical } from "@paula/vertical";
import { createDb } from "../src/client.js";
import { verticalId } from "./data.js";
import { sembrar } from "./sembrar.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL no definida");
const { db, sql: pg } = createDb(url);

const paquete = cargarVertical(verticalId()); // RN-08.1: si es inválido, se detiene con archivo/fila/campo
try {
  const r = await sembrar(db, paquete);
  console.log(`Seed OK: ${r.productos} productos, ${r.parametros} parámetros`);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await pg.end();
}
