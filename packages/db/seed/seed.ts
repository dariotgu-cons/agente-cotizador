import { eq, sql } from "drizzle-orm";
import { createDb } from "../src/client.js";
import { configuracion, productos, reglasPrecio } from "../src/schema.js";
import { cargarVertical } from "@paula/vertical";
import { seedConfiguracion } from "./configuracion.js";
import { configDePaquete, productosDePaquete, tramosDePaquete, verificarVertical, verticalId } from "./data.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL no definida");
const { db, sql: pg } = createDb(url);

const id = verticalId();
const paquete = cargarVertical(id); // RN-08.1: si es inválido, se detiene con archivo/fila/campo
const catalogo = productosDePaquete(paquete);
const TRAMOS = tramosDePaquete(paquete);
const CONFIG = configDePaquete(paquete);

// RN-08.7: antes de escribir nada, la base no puede tener otro paquete.
const [previo] = await db.select({ valor: configuracion.valor }).from(configuracion).where(eq(configuracion.clave, "vertical"));
try {
  verificarVertical(previo?.valor, id);
} catch (e) {
  console.error((e as Error).message);
  await pg.end();
  process.exit(1);
}

// Idempotente: upsert por sku / (producto, tipo, cantidad_min); configuracion solo agrega claves nuevas.
for (const p of catalogo) {
  const values = {
    sku: p.sku,
    nombre: p.nombre,
    descripcion: p.descripcion,
    categoria: p.categoria,
    unidad: p.unidad,
    precioBase: p.precio_base,
    cantidadMinima: p.cantidad_minima,
    multiplo: p.multiplo,
    permiteDecimal: p.permite_decimal,
    sinonimos: p.sinonimos,
    activo: true,
    imagenUrl: p.imagen_url,
    existencia: p.existencia,
    existenciaMinima: p.existencia_minima,
  };
  await db.insert(productos).values(values).onConflictDoUpdate({
    target: productos.sku,
    set: { ...values, actualizadoEn: sql`now()` },
  });
}

for (const [sku, tramos] of Object.entries(TRAMOS)) {
  const [prod] = await db.select({ id: productos.id }).from(productos).where(eq(productos.sku, sku));
  if (!prod) throw new Error(`Producto ${sku} no existe`);
  for (const t of tramos) {
    await db.insert(reglasPrecio)
      .values({ productoId: prod.id, tipo: "volumen", cantidadMin: t.cantidadMin, pct: t.pct, activa: true, vigenteDesde: null, vigenteHasta: null })
      .onConflictDoUpdate({
        target: [reglasPrecio.productoId, reglasPrecio.tipo, reglasPrecio.cantidadMin],
        set: { pct: t.pct, activa: true, vigenteDesde: null, vigenteHasta: null },
      });
  }
}

await seedConfiguracion(db, CONFIG);

console.log(`Seed OK: ${catalogo.length} productos, ${Object.keys(CONFIG).length} parámetros`);
await pg.end();
