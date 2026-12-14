// Lectura de la cotización para la página pública y su PDF (SPEC-05). Los montos se leen tal como se
// emitieron y nunca se consultan existencias ni la conversación (RN-05.10, RN-06.12).
import { and, asc, eq, ne } from "drizzle-orm";
import type { Db } from "./client.js";
import type { EstadoEmitida } from "./cotizaciones-admin.js";
import { clientes, configuracion, cotizacionItems, cotizaciones, productos } from "./schema.js";

export interface LineaPublica {
  sku: string;
  nombre: string;
  unidad: string;
  cantidad: string;
  precio_unitario: string;
  /** Fracción decimal (ej. "0.0500"). */
  pct_descuento: string;
  descuento: string;
  neto: string;
  sujeto_disponibilidad: boolean;
  imagen_url: string | null;
  categoria: string;
}

export interface CotizacionPublica {
  folio: string;
  /** Fecha de finalización, ISO 8601. */
  fecha: string;
  /** El guardado: el vencimiento por fecha lo decide quien consulta. */
  estado: EstadoEmitida;
  vigente_hasta: string | null;
  cliente: string | null;
  empresa: string | null;
  /** Completo: quien lo muestre debe enmascararlo (RN-05.5). */
  correo: string | null;
  subtotal_neto: string;
  iva: string;
  iva_pct: string | null;
  /** Moneda e impuesto guardados en la cotización (RN-10.4, RN-10.6). */
  moneda: string;
  impuesto_nombre: string;
  total: string;
  lineas: LineaPublica[];
}

export interface DatosEmpresa {
  nombre: string;
  telefono: string;
  correo: string;
  /** IANA, de `configuracion` (RN-10.7). */
  zona_horaria?: string;
}

export interface CotizacionPublicaRepo {
  /** `null` si el token no existe o la cotización no está finalizada (RN-05.2). */
  obtener(token: string): Promise<CotizacionPublica | null>;
  empresa(): Promise<DatosEmpresa>;
}

export function createCotizacionPublicaRepo(db: Db): CotizacionPublicaRepo {
  return {
    async obtener(token) {
      const [r] = await db
        .select({
          id: cotizaciones.id,
          folio: cotizaciones.folio,
          fecha: cotizaciones.finalizadaEn,
          estado: cotizaciones.estado,
          vigente_hasta: cotizaciones.vigenteHasta,
          cliente: clientes.nombre,
          empresa: clientes.empresa,
          correo: clientes.correo,
          subtotal_neto: cotizaciones.subtotalNeto,
          iva: cotizaciones.iva,
          iva_pct: cotizaciones.ivaPct,
          moneda: cotizaciones.moneda,
          impuesto_nombre: cotizaciones.impuestoNombre,
          total: cotizaciones.total,
        })
        .from(cotizaciones)
        .leftJoin(clientes, eq(clientes.id, cotizaciones.clienteId))
        .where(and(eq(cotizaciones.tokenPublico, token), ne(cotizaciones.estado, "borrador")));
      if (!r) return null;
      const { id, ...datos } = r;
      const lineas = await db
        .select({
          sku: cotizacionItems.sku,
          nombre: cotizacionItems.nombre,
          unidad: cotizacionItems.unidad,
          cantidad: cotizacionItems.cantidad,
          precio_unitario: cotizacionItems.precioUnitario,
          pct_descuento: cotizacionItems.pctDescuento,
          descuento: cotizacionItems.descuentoLinea,
          neto: cotizacionItems.netoLinea,
          sujeto_disponibilidad: cotizacionItems.sujetoDisponibilidad,
          imagen_url: productos.imagenUrl,
          categoria: productos.categoria,
        })
        .from(cotizacionItems)
        .innerJoin(productos, eq(productos.id, cotizacionItems.productoId))
        .where(eq(cotizacionItems.cotizacionId, id))
        .orderBy(asc(cotizacionItems.creadoEn));
      return {
        ...datos,
        folio: datos.folio!,
        fecha: datos.fecha!.toISOString(),
        estado: datos.estado as EstadoEmitida,
        lineas,
      };
    },

    async empresa() {
      const filas = await db.select().from(configuracion);
      const cfg = new Map(filas.map((f) => [f.clave, f.valor]));
      // Valores por defecto de SPEC-05 (parámetros) y DEC-10.
      return {
        nombre: cfg.get("nombre_empresa") || "Materiales Horizonte",
        telefono: cfg.get("contacto_telefono") || "+503 2200-0000",
        correo: cfg.get("contacto_correo") || "ventas.materialeshorizonte@yopmail.com",
        zona_horaria: cfg.get("zona_horaria") || undefined,
      };
    },
  };
}
