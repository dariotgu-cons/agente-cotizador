import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { PaqueteCargado } from "@paula/vertical";
import { configuracion, cotizaciones, productos, reglasPrecio } from "../src/schema.js";
import { seedConfiguracion } from "./configuracion.js";
import { configDePaquete, productosDePaquete, tramosDePaquete, verificarMoneda, verificarVertical } from "./data.js";

/** Siembra el paquete. RN-08.7: si la base tiene otro `vertical`, lanza antes de escribir nada. */
export async function sembrar(db: PgDatabase<PgQueryResultHKT, any>, paquete: PaqueteCargado) {
  const catalogo = productosDePaquete(paquete);
  const TRAMOS = tramosDePaquete(paquete);
  const CONFIG = configDePaquete(paquete);

  const [previo] = await db.select({ valor: configuracion.valor }).from(configuracion).where(eq(configuracion.clave, "vertical"));
  verificarVertical(previo?.valor, paquete.id);
  const [monedaPrevia] = await db.select({ valor: configuracion.valor }).from(configuracion).where(eq(configuracion.clave, "moneda"));
  const [alguna] = await db.select({ id: cotizaciones.id }).from(cotizaciones).limit(1);
  verificarMoneda(monedaPrevia?.valor, CONFIG.moneda!, alguna !== undefined);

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
      ...(p.atributos ? { atributos: p.atributos } : {}),
      ...(p.codigos ? { codigos: p.codigos } : {}),
      ...(p.plazo_entrega_dias !== undefined ? { plazoEntregaDias: p.plazo_entrega_dias } : {}),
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
  return { productos: catalogo.length, parametros: Object.keys(CONFIG).length };
}
