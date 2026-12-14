import {
  pgTable, pgEnum, uuid, text, boolean, numeric, integer, timestamp, date, jsonb, uniqueIndex, index,
} from "drizzle-orm/pg-core";
// Relativo (no `@paula/agent`): agent depende de db y crearía un ciclo; monedas.ts no tiene dependencias.
import { IMPUESTO_POR_DEFECTO, MONEDA_POR_DEFECTO } from "../../agent/src/monedas.js";

const money = (name: string) => numeric(name, { precision: 12, scale: 2 });
const qty = (name: string) => numeric(name, { precision: 12, scale: 2 });
const createdAt = () => timestamp("creado_en", { withTimezone: true }).notNull().defaultNow();

export const estadoCotizacion = pgEnum("estado_cotizacion", ["borrador", "enviada", "aceptada", "vencida"]);
export const tipoRegla = pgEnum("tipo_regla", ["volumen"]);
export const origenMovimiento = pgEnum("origen_movimiento", ["panel", "integracion"]);
export const rolMensaje = pgEnum("rol_mensaje", ["cliente", "paula", "tool"]);

export const productos = pgTable("productos", {
  id: uuid("id").primaryKey().defaultRandom(),
  sku: text("sku").notNull().unique(),
  nombre: text("nombre").notNull(),
  descripcion: text("descripcion"),
  categoria: text("categoria").notNull(),
  unidad: text("unidad").notNull(),
  precioBase: money("precio_base").notNull(),
  cantidadMinima: qty("cantidad_minima").notNull().default("1"),
  multiplo: qty("multiplo").notNull().default("1"),
  permiteDecimal: boolean("permite_decimal").notNull().default(false),
  sinonimos: text("sinonimos").array().notNull().default([]),
  activo: boolean("activo").notNull().default(true),
  imagenUrl: text("imagen_url"),
  existencia: qty("existencia").notNull().default("0"),
  existenciaMinima: qty("existencia_minima").notNull().default("10"),
  /** Ficha técnica declarada por el paquete (SPEC-08 RN-08.14). */
  atributos: jsonb("atributos").$type<Record<string, string | number | boolean>>().notNull().default({}),
  /** Números de parte, OEM y equivalencias (SPEC-08 RN-08.17). */
  codigos: text("codigos").array().notNull().default([]),
  /** Días hábiles de entrega si está agotado o la cantidad excede la existencia (SPEC-08 RN-08.22). */
  plazoEntregaDias: integer("plazo_entrega_dias"),
  creadoEn: createdAt(),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
});

export const reglasPrecio = pgTable("reglas_precio", {
  id: uuid("id").primaryKey().defaultRandom(),
  productoId: uuid("producto_id").notNull().references(() => productos.id),
  tipo: tipoRegla("tipo").notNull().default("volumen"),
  cantidadMin: qty("cantidad_min").notNull(),
  pct: numeric("pct", { precision: 5, scale: 4 }).notNull(),
  activa: boolean("activa").notNull().default(true),
  vigenteDesde: date("vigente_desde", { mode: "string" }),
  vigenteHasta: date("vigente_hasta", { mode: "string" }),
}, (t) => [uniqueIndex("reglas_precio_prod_tipo_min").on(t.productoId, t.tipo, t.cantidadMin)]);

export const clientes = pgTable("clientes", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  empresa: text("empresa"),
  correo: text("correo"),
  creadoEn: createdAt(),
});

export const conversaciones = pgTable("conversaciones", {
  id: uuid("id").primaryKey().defaultRandom(),
  clienteId: uuid("cliente_id").references(() => clientes.id),
  ip: text("ip"),
  escalada: boolean("escalada").notNull().default(false),
  motivoEscalamiento: text("motivo_escalamiento"),
  iniciadaEn: timestamp("iniciada_en", { withTimezone: true }).notNull().defaultNow(),
  cerradaEn: timestamp("cerrada_en", { withTimezone: true }),
});

export const mensajes = pgTable("mensajes", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversacionId: uuid("conversacion_id").notNull().references(() => conversaciones.id),
  rol: rolMensaje("rol").notNull(),
  contenido: text("contenido"),
  tool: text("tool"),
  datos: jsonb("datos"),
  creadoEn: createdAt(),
}, (t) => [index("mensajes_conversacion_idx").on(t.conversacionId, t.creadoEn)]);

export const folioContadores = pgTable("folio_contadores", {
  anio: integer("anio").primaryKey(),
  ultimo: integer("ultimo").notNull().default(0),
});

export const cotizaciones = pgTable("cotizaciones", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversacionId: uuid("conversacion_id").notNull().unique().references(() => conversaciones.id),
  clienteId: uuid("cliente_id").references(() => clientes.id),
  folio: text("folio").unique(),
  tokenPublico: text("token_publico").unique(),
  estado: estadoCotizacion("estado").notNull().default("borrador"),
  subtotalNeto: money("subtotal_neto").notNull().default("0"),
  iva: money("iva").notNull().default("0"),
  total: money("total").notNull().default("0"),
  ivaPct: numeric("iva_pct", { precision: 5, scale: 4 }),
  /** ISO 4217 al crear el borrador; no cambia después (RN-10.4). */
  moneda: text("moneda").notNull().default(MONEDA_POR_DEFECTO),
  /** IVA, ISV, ITBIS… (RN-10.6). */
  impuestoNombre: text("impuesto_nombre").notNull().default(IMPUESTO_POR_DEFECTO),
  vigenteHasta: date("vigente_hasta"),
  creadoEn: createdAt(),
  finalizadaEn: timestamp("finalizada_en", { withTimezone: true }),
});

export const cotizacionItems = pgTable("cotizacion_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  cotizacionId: uuid("cotizacion_id").notNull().references(() => cotizaciones.id, { onDelete: "cascade" }),
  productoId: uuid("producto_id").notNull().references(() => productos.id),
  sku: text("sku").notNull(),
  nombre: text("nombre").notNull(),
  unidad: text("unidad").notNull(),
  cantidad: qty("cantidad").notNull(),
  precioUnitario: money("precio_unitario").notNull(),
  brutoLinea: money("bruto_linea").notNull(),
  pctDescuento: numeric("pct_descuento", { precision: 5, scale: 4 }).notNull().default("0"),
  descuentoLinea: money("descuento_linea").notNull().default("0"),
  netoLinea: money("neto_linea").notNull(),
  sujetoDisponibilidad: boolean("sujeto_disponibilidad").notNull().default(false),
  creadoEn: createdAt(),
}, (t) => [uniqueIndex("cotizacion_items_cot_sku").on(t.cotizacionId, t.sku)]);

export const movimientosInventario = pgTable("movimientos_inventario", {
  id: uuid("id").primaryKey().defaultRandom(),
  productoId: uuid("producto_id").notNull().references(() => productos.id),
  existenciaAnterior: qty("existencia_anterior").notNull(),
  existenciaNueva: qty("existencia_nueva").notNull(),
  motivo: text("motivo").notNull(),
  origen: origenMovimiento("origen").notNull().default("panel"),
  creadoEn: createdAt(),
});

export const configuracion = pgTable("configuracion", {
  clave: text("clave").primaryKey(),
  valor: text("valor").notNull(),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
});
