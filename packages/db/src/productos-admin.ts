// Persistencia de productos, tramos e inventario del panel (SPEC-07, SPEC-06 RN-06.9). Sin caché (RN-01.10).
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "./client.js";
import { configuracion, movimientosInventario, productos, reglasPrecio } from "./schema.js";

/** Montos y cantidades son decimales como string: nunca `number` flotante. */
export interface ProductoAdmin {
  sku: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
  unidad: string;
  precio_base: string;
  cantidad_minima: string;
  multiplo: string;
  permite_decimal: boolean;
  sinonimos: string[];
  activo: boolean;
  imagen_url: string | null;
  existencia: string;
  existencia_minima: string;
  /** Ficha técnica (SPEC-08 RN-08.14). */
  atributos: Record<string, string | number | boolean>;
  /** Números de parte (SPEC-08 RN-08.17). */
  codigos: string[];
}

export type ProductoNuevo = Omit<ProductoAdmin, "imagen_url">;
/** El SKU no se edita (RN-07.7), la existencia solo cambia por ajustes (RN-06.3) y la imagen va por su ruta. */
export type ProductoCambios = Partial<Omit<ProductoNuevo, "sku" | "existencia">>;

export interface Tramo {
  cantidad_min: string;
  /** Fracción decimal, como en `reglas_precio` (ej. "0.0500"). */
  pct: string;
  activa: boolean;
  vigente_desde: string | null;
  vigente_hasta: string | null;
}

export interface Movimiento {
  fecha: string;
  existencia_anterior: string;
  existencia_nueva: string;
  motivo: string;
  origen: "panel" | "integracion";
}

export interface ProductosAdminRepo {
  listar(): Promise<ProductoAdmin[]>;
  obtener(sku: string): Promise<ProductoAdmin | null>;
  /** null si el SKU ya existe. */
  crear(p: ProductoNuevo): Promise<ProductoAdmin | null>;
  actualizar(sku: string, cambios: ProductoCambios): Promise<ProductoAdmin | null>;
  tramos(sku: string): Promise<Tramo[]>;
  /** false si el producto no existe. */
  reemplazarTramos(sku: string, tramos: Tramo[]): Promise<boolean>;
  /** Del más reciente al más antiguo (RN-07.11). */
  historial(sku: string): Promise<Movimiento[]>;
  /** Atómico: `calcular` recibe la existencia actual; si devuelve null no cambia nada. */
  ajustar(
    sku: string,
    motivo: string,
    calcular: (actual: string) => string | null,
  ): Promise<{ producto: ProductoAdmin; movimiento: Movimiento } | "no_encontrado" | "rechazado">;
  unidadesPermitidas(): Promise<string[]>;
}

/** Valor por defecto del parámetro `unidades_permitidas` (SPEC-07, RN-01.4). */
export const UNIDADES_POR_DEFECTO = ["unidad", "saco", "metro", "m²", "m³", "galón", "caja"];

const toProducto = (r: typeof productos.$inferSelect): ProductoAdmin => ({
  sku: r.sku,
  nombre: r.nombre,
  descripcion: r.descripcion,
  categoria: r.categoria,
  unidad: r.unidad,
  precio_base: r.precioBase,
  cantidad_minima: r.cantidadMinima,
  multiplo: r.multiplo,
  permite_decimal: r.permiteDecimal,
  sinonimos: r.sinonimos,
  atributos: r.atributos,
  codigos: r.codigos,
  activo: r.activo,
  imagen_url: r.imagenUrl,
  existencia: r.existencia,
  existencia_minima: r.existenciaMinima,
});

/** Solo las columnas presentes: Drizzle omite las `undefined`. */
const toColumnas = (p: ProductoCambios) => ({
  nombre: p.nombre,
  descripcion: p.descripcion,
  categoria: p.categoria,
  unidad: p.unidad,
  precioBase: p.precio_base,
  cantidadMinima: p.cantidad_minima,
  multiplo: p.multiplo,
  permiteDecimal: p.permite_decimal,
  sinonimos: p.sinonimos,
  atributos: p.atributos,
  codigos: p.codigos,
  activo: p.activo,
  existenciaMinima: p.existencia_minima,
});

const toMovimiento = (r: typeof movimientosInventario.$inferSelect): Movimiento => ({
  fecha: r.creadoEn.toISOString(),
  existencia_anterior: r.existenciaAnterior,
  existencia_nueva: r.existenciaNueva,
  motivo: r.motivo,
  origen: r.origen,
});

export function createProductosAdminRepo(db: Db): ProductosAdminRepo {
  const idDe = async (sku: string) =>
    (await db.select({ id: productos.id }).from(productos).where(eq(productos.sku, sku)))[0]?.id;

  return {
    async listar() {
      return (await db.select().from(productos)).map(toProducto);
    },

    async obtener(sku) {
      const [r] = await db.select().from(productos).where(eq(productos.sku, sku));
      return r ? toProducto(r) : null;
    },

    async crear(p) {
      const [r] = await db
        .insert(productos)
        .values({
          ...toColumnas(p),
          sku: p.sku,
          nombre: p.nombre,
          categoria: p.categoria,
          unidad: p.unidad,
          precioBase: p.precio_base,
          existencia: p.existencia,
        })
        .onConflictDoNothing({ target: productos.sku })
        .returning();
      return r ? toProducto(r) : null;
    },

    async actualizar(sku, cambios) {
      const [r] = await db
        .update(productos)
        .set({ ...toColumnas(cambios), actualizadoEn: sql`now()` })
        .where(eq(productos.sku, sku))
        .returning();
      return r ? toProducto(r) : null;
    },

    async tramos(sku) {
      const rows = await db
        .select({ r: reglasPrecio })
        .from(reglasPrecio)
        .innerJoin(productos, eq(productos.id, reglasPrecio.productoId))
        .where(and(eq(productos.sku, sku), eq(reglasPrecio.tipo, "volumen")))
        .orderBy(reglasPrecio.cantidadMin);
      return rows.map(({ r }) => ({
        cantidad_min: r.cantidadMin,
        pct: r.pct,
        activa: r.activa,
        vigente_desde: r.vigenteDesde,
        vigente_hasta: r.vigenteHasta,
      }));
    },

    async reemplazarTramos(sku, tramos) {
      const productoId = await idDe(sku);
      if (!productoId) return false;
      await db.transaction(async (tx) => {
        // Bloquea el producto para que dos guardados simultáneos no se mezclen.
        await tx.select({ id: productos.id }).from(productos).where(eq(productos.id, productoId)).for("update");
        await tx
          .delete(reglasPrecio)
          .where(and(eq(reglasPrecio.productoId, productoId), eq(reglasPrecio.tipo, "volumen")));
        if (tramos.length === 0) return;
        await tx.insert(reglasPrecio).values(
          tramos.map((t) => ({
            productoId,
            cantidadMin: t.cantidad_min,
            pct: t.pct,
            activa: t.activa,
            vigenteDesde: t.vigente_desde,
            vigenteHasta: t.vigente_hasta,
          })),
        );
      });
      return true;
    },

    async historial(sku) {
      const rows = await db
        .select({ m: movimientosInventario })
        .from(movimientosInventario)
        .innerJoin(productos, eq(productos.id, movimientosInventario.productoId))
        .where(eq(productos.sku, sku))
        .orderBy(desc(movimientosInventario.creadoEn));
      return rows.map(({ m }) => toMovimiento(m));
    },

    async ajustar(sku, motivo, calcular) {
      return db.transaction(async (tx) => {
        const [actual] = await tx.select().from(productos).where(eq(productos.sku, sku)).for("update");
        if (!actual) return "no_encontrado" as const;
        const nueva = calcular(actual.existencia);
        if (nueva === null) return "rechazado" as const;
        const [r] = await tx
          .update(productos)
          .set({ existencia: nueva, actualizadoEn: sql`now()` })
          .where(eq(productos.id, actual.id))
          .returning();
        const [m] = await tx
          .insert(movimientosInventario)
          .values({
            productoId: actual.id,
            existenciaAnterior: actual.existencia,
            existenciaNueva: nueva,
            motivo,
            origen: "panel",
          })
          .returning();
        return { producto: toProducto(r!), movimiento: toMovimiento(m!) };
      });
    },

    async unidadesPermitidas() {
      const [r] = await db
        .select({ valor: configuracion.valor })
        .from(configuracion)
        .where(eq(configuracion.clave, "unidades_permitidas"));
      const lista = r?.valor.split(",").map((u) => u.trim()).filter(Boolean) ?? [];
      return lista.length > 0 ? lista : UNIDADES_POR_DEFECTO;
    },
  };
}
