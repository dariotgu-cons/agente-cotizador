// Implementaciones Drizzle de CatalogoRepo y CotizacionRepo (SPEC-01, SPEC-04, SPEC-06).
import { and, eq, sql } from "drizzle-orm";
import {
  clientes, configuracion, conversaciones, cotizacionItems, cotizaciones, folioContadores, productos, reglasPrecio,
  type Db,
} from "@paula/db";
import { z } from "zod";
import { IMPUESTO_POR_DEFECTO, MONEDA_POR_DEFECTO } from "./monedas.js";
import { calcularCotizacion, type ReglaPrecio } from "./pricing.js";
import type { CatalogoRepo, ProductoCatalogo } from "./tools/buscar-productos.js";
import type { Borrador, CotizacionRepo, LineaGuardada } from "./tools/cotizacion.js";

// Latencia de voz (T-2.6): postgres.js describe toda consulta con parámetros sin tipo antes de ejecutarla
// (2 viajes de ~125 ms). En el turno de voz se consulta sin parámetros o declarando su tipo (1 viaje).
const OID = { text: 25, numeric: 1700, uuid: 2950 } as const;

/** Literal SQL de un uuid. Solo tras validarlo: nunca acepta otro texto (regla dura 5). */
const uuidLiteral = (v: string) => sql.raw(`'${z.string().uuid().parse(v)}'`);

/** Sin caché: refleja la base en cada llamada (CA-01.7, RN-06.4). */
export function createCatalogoRepo(db: Db): CatalogoRepo {
  return {
    async listarActivos(): Promise<ProductoCatalogo[]> {
      const rows = await db.select().from(productos).where(sql`${productos.activo}`); // sin parámetro
      return rows.map((p) => ({
        sku: p.sku,
        nombre: p.nombre,
        descripcion: p.descripcion,
        categoria: p.categoria,
        unidad: p.unidad,
        precio_base: p.precioBase,
        cantidad_minima: p.cantidadMinima,
        multiplo: p.multiplo,
        permite_decimal: p.permiteDecimal,
        sinonimos: p.sinonimos,
        activo: p.activo,
        imagen_url: p.imagenUrl,
        existencia: p.existencia,
        existencia_minima: p.existenciaMinima,
        atributos: p.atributos,
        codigos: p.codigos,
        plazo_entrega_dias: p.plazoEntregaDias,
      }));
    },
  };
}

/** Imagen del producto, incluidos los inactivos (RN-07.17). */
export function createImagenRepo(db: Db) {
  return {
    async existe(sku: string): Promise<boolean> {
      return (await db.select({ id: productos.id }).from(productos).where(eq(productos.sku, sku))).length > 0;
    },
    async guardarUrl(sku: string, url: string | null): Promise<void> {
      await db.update(productos).set({ imagenUrl: url, actualizadoEn: sql`now()` }).where(eq(productos.sku, sku));
    },
  };
}

export async function cargarReglas(db: Db): Promise<ReglaPrecio[]> {
  const rows = await db
    .select({ sku: productos.sku, cantidadMin: reglasPrecio.cantidadMin, pct: reglasPrecio.pct, tipo: reglasPrecio.tipo,
      activa: reglasPrecio.activa, vigenteDesde: reglasPrecio.vigenteDesde, vigenteHasta: reglasPrecio.vigenteHasta })
    .from(reglasPrecio)
    .innerJoin(productos, eq(productos.id, reglasPrecio.productoId));
  return rows.map((r) => ({
    sku: r.sku,
    tipo: r.tipo,
    cantidad_min: Number(r.cantidadMin),
    pct: r.pct,
    activa: r.activa,
    vigente_desde: r.vigenteDesde,
    vigente_hasta: r.vigenteHasta,
  }));
}

export async function cargarConfig(db: Db): Promise<Record<string, string>> {
  const rows = await db.select().from(configuracion);
  return Object.fromEntries(rows.map((r) => [r.clave, r.valor]));
}

/** Crea la conversación (RN-03.19) y devuelve su id. */
export async function crearConversacion(db: Db, ip: string | null = null): Promise<string> {
  const [c] = await db.insert(conversaciones).values({ ip }).returning({ id: conversaciones.id });
  return c!.id;
}

export interface CotizacionRepoOpts {
  iva_pct: string;
  /** Moneda e impuesto de la instancia; se guardan en la cotización al crear el borrador (RN-10.4, RN-10.6). */
  moneda?: string;
  impuesto_nombre?: string;
  /** YYYY-MM-DD en la zona horaria de la instancia (RN-10.7): `fechaEnZona(zona)`. */
  hoy: () => string;
  /** Reglas de precio (p. ej. con caché TTL corto). Por defecto se leen de la base. */
  reglas?: () => Promise<ReglaPrecio[]>;
}

export function createCotizacionRepo(db: Db, opts: CotizacionRepoOpts): CotizacionRepo {
  return {
    async obtenerBorrador(conversacionId): Promise<Borrador | null> {
      // Un solo viaje: cabecera + ítems (LEFT JOIN) en lugar de dos consultas secuenciales.
      const rows = await db
        .select({ c: cotizaciones, i: cotizacionItems })
        .from(cotizaciones)
        .leftJoin(cotizacionItems, eq(cotizacionItems.cotizacionId, cotizaciones.id))
        .where(eq(cotizaciones.conversacionId, uuidLiteral(conversacionId)))
        .orderBy(cotizacionItems.creadoEn);
      const c = rows[0]?.c;
      if (!c) return null;
      return {
        cliente_id: c.clienteId,
        ...(c.estado !== "borrador"
          ? { finalizada: { folio: c.folio!, token_publico: c.tokenPublico!, total: c.total } }
          : {}),
        lineas: rows.flatMap(({ i }) =>
          i
            ? [{
                sku: i.sku,
                cantidad: Number(i.cantidad),
                precio_unitario: i.precioUnitario,
                nombre: i.nombre,
                unidad: i.unidad,
                sujeto_disponibilidad: i.sujetoDisponibilidad,
              }]
            : [],
        ),
      };
    },

    async guardarLineas(conversacionId, lineas: LineaGuardada[]) {
      if (lineas.length === 0) {
        await db
          .delete(cotizaciones) // RN-02.10: items en cascada
          .where(and(eq(cotizaciones.conversacionId, conversacionId), eq(cotizaciones.estado, "borrador")));
        return;
      }
      const calc = calcularCotizacion(
        lineas.map((l) => ({ sku: l.sku, cantidad: l.cantidad, precio_unitario: l.precio_unitario })),
        await (opts.reglas ?? (() => cargarReglas(db)))(),
        { iva_pct: opts.iva_pct },
        opts.hoy(),
      );
      const filas = JSON.stringify(
        lineas.map((l, i) => {
          const k = calc.lineas[i]!;
          return {
            ord: i, sku: l.sku, nombre: l.nombre, unidad: l.unidad, cantidad: String(l.cantidad),
            precio_unitario: l.precio_unitario, bruto: k.bruto, pct: k.pct_descuento, descuento: k.descuento, neto: k.neto,
            sujeto: l.sujeto_disponibilidad,
          };
        }),
      );
      // Una sola sentencia atómica (cabecera + ítems): cada viaje a la base cuesta ~140 ms y antes eran ~9.
      // Si la cotización ya no es borrador, "cot" sale vacío y no se escribe nada (RN-04.6).
      // Los ítems se actualizan por (cotizacion_id, sku) y se borran solo los que ya no están: filas disjuntas.
      const c = db.$client;
      const conv = c.typed(conversacionId, OID.uuid);
      const monto = (v: string) => c.typed(v, OID.numeric);
      const moneda = c.typed(opts.moneda ?? MONEDA_POR_DEFECTO, OID.text);
      const impuesto = c.typed(opts.impuesto_nombre ?? IMPUESTO_POR_DEFECTO, OID.text);
      await c`
        with l as (
          select * from jsonb_to_recordset(${c.typed(filas, OID.text)}::text::jsonb) as x(
            ord int, sku text, nombre text, unidad text, cantidad text, precio_unitario text,
            bruto text, pct text, descuento text, neto text, sujeto boolean)
        ), cot as (
          insert into cotizaciones (conversacion_id, cliente_id, subtotal_neto, iva, total, moneda, impuesto_nombre)
          values (${conv}, (select cliente_id from conversaciones where id = ${conv}),
                  ${monto(calc.subtotal_neto)}, ${monto(calc.iva)}, ${monto(calc.total)}, ${moneda}, ${impuesto})
          on conflict (conversacion_id) do update
            set subtotal_neto = excluded.subtotal_neto, iva = excluded.iva, total = excluded.total
            where cotizaciones.estado = 'borrador'
          returning id
        ), del as (
          delete from cotizacion_items
          where cotizacion_id in (select id from cot) and sku not in (select sku from l)
        )
        insert into cotizacion_items (cotizacion_id, producto_id, sku, nombre, unidad, cantidad, precio_unitario,
          bruto_linea, pct_descuento, descuento_linea, neto_linea, sujeto_disponibilidad, creado_en)
        select cot.id, p.id, l.sku, l.nombre, l.unidad, l.cantidad::numeric, l.precio_unitario::numeric,
          l.bruto::numeric, l.pct::numeric, l.descuento::numeric, l.neto::numeric, l.sujeto,
          now() + l.ord * interval '1 microsecond'
        from cot cross join l join productos p on p.sku = l.sku
        on conflict (cotizacion_id, sku) do update set
          nombre = excluded.nombre, unidad = excluded.unidad, cantidad = excluded.cantidad,
          precio_unitario = excluded.precio_unitario, bruto_linea = excluded.bruto_linea,
          pct_descuento = excluded.pct_descuento, descuento_linea = excluded.descuento_linea,
          neto_linea = excluded.neto_linea, sujeto_disponibilidad = excluded.sujeto_disponibilidad
      `;
    },

    async registrarCliente(conversacionId, nombre, empresa) {
      // Una sola sentencia atómica: con transacción eran unos 10 viajes a la base.
      const c = db.$client;
      const conv = c.typed(conversacionId, OID.uuid);
      const n = c.typed(nombre, OID.text);
      const e = c.typed(empresa, OID.text);
      const [fila] = await c<{ id: string }[]>`
        with conv as (
          select cliente_id from conversaciones where id = ${conv} for update
        ), upd as (
          update clientes set nombre = ${n}, empresa = ${e} where id = (select cliente_id from conv) returning id
        ), ins as (
          insert into clientes (nombre, empresa) select ${n}, ${e} from conv where cliente_id is null returning id
        ), cli as (
          select id from upd union all select id from ins
        ), cv as (
          update conversaciones set cliente_id = (select id from ins) where id = ${conv} and exists (select 1 from ins)
        ), cot as (
          update cotizaciones set cliente_id = (select id from cli) where conversacion_id = ${conv}
        )
        select id from cli`;
      return fila!.id;
    },

    async guardarCorreo(conversacionId, correo) {
      const [conv] = await db.select().from(conversaciones).where(eq(conversaciones.id, conversacionId));
      if (conv?.clienteId) {
        await db.update(clientes).set({ correo }).where(eq(clientes.id, conv.clienteId));
        return;
      }
      // Correo antes del nombre: cliente provisional que registrarCliente completará.
      const [c] = await db.insert(clientes).values({ nombre: "(sin nombre)", correo }).returning({ id: clientes.id });
      await db.update(conversaciones).set({ clienteId: c!.id }).where(eq(conversaciones.id, conversacionId));
    },

    async finalizar(conversacionId, datos) {
      return db.transaction(async (tx) => {
        const anio = Number(opts.hoy().slice(0, 4));
        const [cont] = await tx
          .insert(folioContadores)
          .values({ anio, ultimo: 1 })
          .onConflictDoUpdate({ target: folioContadores.anio, set: { ultimo: sql`${folioContadores.ultimo} + 1` } })
          .returning({ ultimo: folioContadores.ultimo });
        const folio = `COT-${anio}-${String(cont!.ultimo).padStart(4, "0")}`;
        await tx
          .update(cotizaciones)
          .set({
            folio,
            tokenPublico: datos.token_publico,
            estado: "enviada",
            subtotalNeto: datos.subtotal_neto,
            iva: datos.iva,
            total: datos.total,
            ivaPct: opts.iva_pct,
            vigenteHasta: datos.vigente_hasta,
            finalizadaEn: new Date(),
          })
          .where(and(eq(cotizaciones.conversacionId, conversacionId), eq(cotizaciones.estado, "borrador")));
        return { folio };
      });
    },

    async marcarEscalada(conversacionId, motivo) {
      await db
        .update(conversaciones)
        .set({ escalada: true, motivoEscalamiento: motivo })
        .where(eq(conversaciones.id, conversacionId));
    },
  };
}
