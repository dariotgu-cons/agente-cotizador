// Lectura de cotizaciones para el panel y marca de aceptada (SPEC-07 RN-07.12 a RN-07.14).
// Los montos se leen tal como se emitieron: aquí no se calcula nada.
import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "./client.js";
import { clientes, cotizacionItems, cotizaciones, mensajes } from "./schema.js";

export type EstadoEmitida = "enviada" | "aceptada" | "vencida";

export interface CotizacionAdminResumen {
  folio: string;
  /** Fecha de finalización, ISO 8601. */
  fecha: string;
  cliente: string | null;
  empresa: string | null;
  total: string;
  /** ISO 4217 guardado en la cotización (RN-10.4). */
  moneda: string;
  /** El guardado: el vencimiento por fecha lo decide quien consulta. */
  estado: EstadoEmitida;
  vigente_hasta: string | null;
  sujeto_disponibilidad: boolean;
}

export interface CotizacionAdminLinea {
  sku: string;
  nombre: string;
  unidad: string;
  cantidad: string;
  precio_unitario: string;
  bruto: string;
  /** Fracción decimal (ej. "0.0500"). */
  pct_descuento: string;
  descuento: string;
  neto: string;
  sujeto_disponibilidad: boolean;
}

export interface MensajeAdmin {
  rol: "cliente" | "paula";
  contenido: string;
  fecha: string;
}

export interface CotizacionAdminDetalle extends Omit<CotizacionAdminResumen, "sujeto_disponibilidad"> {
  subtotal_neto: string;
  iva: string;
  iva_pct: string | null;
  moneda: string;
  impuesto_nombre: string;
  token_publico: string;
  lineas: CotizacionAdminLinea[];
  mensajes: MensajeAdmin[];
}

export interface CotizacionesAdminRepo {
  /** Solo finalizadas (RN-04.8), de la más reciente a la más antigua. */
  listar(): Promise<CotizacionAdminResumen[]>;
  obtener(folio: string): Promise<CotizacionAdminDetalle | null>;
  /** false si no estaba `enviada` y vigente a la fecha `hoy` (YYYY-MM-DD). */
  aceptar(folio: string, hoy: string): Promise<boolean>;
}

const cabecera = {
  folio: cotizaciones.folio,
  fecha: cotizaciones.finalizadaEn,
  cliente: clientes.nombre,
  empresa: clientes.empresa,
  total: cotizaciones.total,
  estado: cotizaciones.estado,
  vigente_hasta: cotizaciones.vigenteHasta,
  moneda: cotizaciones.moneda,
};

const emitida = <T extends { folio: string | null; fecha: Date | null; estado: string }>(r: T) => ({
  ...r,
  folio: r.folio!,
  fecha: r.fecha!.toISOString(),
  estado: r.estado as EstadoEmitida,
});

export function createCotizacionesAdminRepo(db: Db): CotizacionesAdminRepo {
  return {
    async listar() {
      const rows = await db
        .select({
          ...cabecera,
          // Columnas calificadas a mano: Drizzle puede escribirlas sin tabla dentro de una subconsulta.
          sujeto_disponibilidad: sql<boolean>`exists (select 1 from ${cotizacionItems} where ${cotizacionItems}."cotizacion_id" = ${cotizaciones}."id" and ${cotizacionItems}."sujeto_disponibilidad")`,
        })
        .from(cotizaciones)
        .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
        .where(ne(cotizaciones.estado, "borrador"))
        .orderBy(desc(cotizaciones.finalizadaEn));
      return rows.map(emitida);
    },

    async obtener(folio) {
      const [r] = await db
        .select({
          ...cabecera,
          id: cotizaciones.id,
          conversacionId: cotizaciones.conversacionId,
          subtotal_neto: cotizaciones.subtotalNeto,
          iva: cotizaciones.iva,
          iva_pct: cotizaciones.ivaPct,
          impuesto_nombre: cotizaciones.impuestoNombre,
          token_publico: cotizaciones.tokenPublico,
        })
        .from(cotizaciones)
        .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
        .where(and(eq(cotizaciones.folio, folio), ne(cotizaciones.estado, "borrador")));
      if (!r) return null;
      const { id, conversacionId, ...datos } = r;
      const [items, charla] = await Promise.all([
        db.select().from(cotizacionItems).where(eq(cotizacionItems.cotizacionId, id)).orderBy(asc(cotizacionItems.creadoEn)),
        db
          .select({ rol: mensajes.rol, contenido: mensajes.contenido, fecha: mensajes.creadoEn })
          .from(mensajes)
          .where(and(eq(mensajes.conversacionId, conversacionId), inArray(mensajes.rol, ["cliente", "paula"])))
          .orderBy(asc(mensajes.creadoEn)),
      ]);
      return {
        ...emitida(datos),
        token_publico: datos.token_publico!,
        lineas: items.map((i) => ({
          sku: i.sku,
          nombre: i.nombre,
          unidad: i.unidad,
          cantidad: i.cantidad,
          precio_unitario: i.precioUnitario,
          bruto: i.brutoLinea,
          pct_descuento: i.pctDescuento,
          descuento: i.descuentoLinea,
          neto: i.netoLinea,
          sujeto_disponibilidad: i.sujetoDisponibilidad,
        })),
        mensajes: charla.flatMap((m) =>
          m.contenido ? [{ rol: m.rol as MensajeAdmin["rol"], contenido: m.contenido, fecha: m.fecha.toISOString() }] : [],
        ),
      };
    },

    async aceptar(folio, hoy) {
      const rows = await db
        .update(cotizaciones)
        .set({ estado: "aceptada" })
        .where(
          and(
            eq(cotizaciones.folio, folio),
            eq(cotizaciones.estado, "enviada"),
            or(isNull(cotizaciones.vigenteHasta), gte(cotizaciones.vigenteHasta, hoy)),
          ),
        )
        .returning({ id: cotizaciones.id });
      return rows.length > 0;
    },
  };
}
