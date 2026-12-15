import { z } from "zod";

// Import relativo y no `@paula/agent`: agent depende de db y db de este paquete (ciclo). monedas.ts no tiene dependencias.
import { CODIGOS_MONEDA } from "../../agent/src/monedas.js";

/** Códigos de SPEC-10 RN-10.2, de la tabla única `monedas.ts`. */
export const MONEDAS_SOPORTADAS: readonly string[] = CODIGOS_MONEDA;

const decimal = z.string().regex(/^\d+(\.\d+)?$/, "debe ser un decimal como texto (ej. \"0.13\")");

export const atributoSchema = z.strictObject({
  clave: z.string().regex(/^[a-z][a-z0-9_]*$/),
  etiqueta: z.string().min(1),
  tipo: z.enum(["texto", "numero", "booleano"]),
  buscable: z.boolean(),
  para_modelo: z.boolean(),
});

/** RN-08.2: claves desconocidas son error (p. ej. `trato`, RN-08.11). */
export const verticalSchema = z.strictObject({
  id: z.string().regex(/^_?[a-z0-9][a-z0-9-]*$/),
  extiende: z.string().nullable(),
  tasa_conversion: decimal.nullable(),
  marca: z.strictObject({
    nombre_empresa: z.string().min(1),
    logo: z.string().min(1),
    color_primario: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  }),
  agente: z.strictObject({
    nombre: z.string().min(1),
    voz: z.string().min(1),
    /** RN-08.23; ausente equivale a `directa`. */
    estilo_venta: z.enum(["directa", "consultiva"]).optional(),
  }),
  region: z.strictObject({
    pais: z.string().length(2),
    moneda: z.string().min(1),
    zona_horaria: z.string().min(1),
    impuesto: z.strictObject({ nombre: z.string().min(1), pct: decimal }),
    contacto_telefono: z.string().min(1),
    contacto_correo: z.string().regex(/@yopmail\.com$/, "los correos de ejemplo usan @yopmail.com (DEC-30)"),
  }),
  catalogo: z.strictObject({
    formato_sku: z.string().min(1),
    unidades: z.array(z.string().min(1)).min(1),
    atributos: z.array(atributoSchema),
  }),
  modulos: z.strictObject({
    codigos_alternos: z.boolean(),
    compatibilidad_vehicular: z.boolean(),
    plazo_entrega: z.boolean(),
  }),
  /** Límites de sesión de voz (SPEC-03). Opcionales: el seed usa 60 por IP/hora y 20 simultáneas si faltan. */
  limites: z.strictObject({
    sesiones_por_ip_hora: z.number().int().positive().optional(),
    sesiones_simultaneas: z.number().int().positive().optional(),
  }).optional(),
  parametros: z.record(z.string(), z.string()),
  textos: z.record(z.string(), z.string()),
});
export type VerticalConfig = z.infer<typeof verticalSchema>;
