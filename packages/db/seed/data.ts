import { cargarVertical, type PaqueteCargado } from "@paula/vertical";
import { z } from "zod";

/** Id del paquete a sembrar (RN-08.6). */
export function verticalId(env: NodeJS.ProcessEnv = process.env): string {
  return env.VERTICAL?.trim() || "construccion";
}

const bool = z.enum(["true", "false"]).transform((v) => v === "true");
const decimal = z.string().regex(/^\d+(\.\d{1,2})?$/);

const filaSchema = z.object({
  sku: z.string().min(1),
  nombre: z.string().min(1),
  descripcion: z.string(),
  categoria: z.string().min(1),
  unidad: z.string().min(1),
  precio_base: decimal,
  cantidad_minima: decimal,
  multiplo: decimal,
  permite_decimal: bool,
  sinonimos: z.string().transform((v) => (v ? v.split("|") : [])),
  existencia: decimal,
  existencia_minima: decimal,
  imagen_url: z.string().min(1),
});
export type ProductoSeed = z.infer<typeof filaSchema>;

export function productosDePaquete(p: PaqueteCargado): ProductoSeed[] {
  return p.catalogo.map((f) => filaSchema.parse(f.valores));
}

export function loadCatalogo(id = verticalId()): ProductoSeed[] {
  return productosDePaquete(cargarVertical(id));
}

/** Tramos de volumen del paquete (SPEC-02). pct como fracción decimal con 4 decimales. */
export function tramosDePaquete(p: PaqueteCargado): Record<string, { cantidadMin: string; pct: string }[]> {
  const out: Record<string, { cantidadMin: string; pct: string }[]> = {};
  for (const { valores: v } of p.tramos) {
    (out[v.sku!] ??= []).push({ cantidadMin: v.cantidad_min!, pct: Number(v.pct).toFixed(4) });
  }
  return out;
}

/** Parámetros de las specs que viven en la tabla `configuracion` (RN-08.6, RN-08.7). */
export function configDePaquete(p: PaqueteCargado): Record<string, string> {
  const c = p.config;
  return {
    vertical: c.id,
    nombre_empresa: c.marca.nombre_empresa,
    color_primario: c.marca.color_primario,
    agente_nombre: c.agente.nombre,
    voz_paula: c.agente.voz,
    pais: c.region.pais,
    moneda: c.region.moneda,
    zona_horaria: c.region.zona_horaria,
    impuesto_nombre: c.region.impuesto.nombre,
    iva_pct: c.region.impuesto.pct,
    contacto_telefono: c.region.contacto_telefono,
    contacto_correo: c.region.contacto_correo,
    unidades_permitidas: c.catalogo.unidades.join(","),
    ...c.parametros,
  };
}

/** RN-08.7: una instancia corre un solo paquete; falla antes de tocar la base. */
export function verificarVertical(existente: string | undefined, id: string): void {
  if (existente !== undefined && existente !== id) {
    throw new Error(
      `La base ya fue sembrada con el paquete "${existente}"; no se puede sembrar "${id}" (una instancia corre un solo paquete).`,
    );
  }
}

export function estadoInventario(existencia: string, minima: string): "agotado" | "bajo" | "disponible" {
  const e = Number(existencia), m = Number(minima);
  return e === 0 ? "agotado" : e <= m ? "bajo" : "disponible";
}
