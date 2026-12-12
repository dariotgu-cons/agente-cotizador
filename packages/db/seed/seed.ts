import { eq, sql } from "drizzle-orm";
import { createDb } from "../src/client.js";
import { productos, reglasPrecio, configuracion } from "../src/schema.js";
import { loadCatalogo, TRAMOS, CONFIG } from "./data.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL no definida");
const { db, sql: pg } = createDb(url);

const catalogo = loadCatalogo();

// Idempotente: upsert por sku / (producto, tipo, cantidad_min) / clave.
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
    alias: p.alias,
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

for (const [clave, valor] of Object.entries(CONFIG)) {
  await db.insert(configuracion).values({ clave, valor })
    .onConflictDoUpdate({ target: configuracion.clave, set: { valor, actualizadoEn: sql`now()` } });
}

console.log(`Seed OK: ${catalogo.length} productos, ${Object.keys(CONFIG).length} parámetros`);
await pg.end();
