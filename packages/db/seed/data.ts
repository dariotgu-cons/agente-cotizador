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
export type ProductoSeed = z.infer<typeof filaSchema> & {
  /** Solo si el paquete declara atributos (RN-08.14). */
  atributos?: Record<string, string | number | boolean>;
  /** Solo con el módulo `codigos_alternos` (RN-08.17). */
  codigos?: string[];
  /** Solo con el módulo `plazo_entrega` (RN-08.22). */
  plazo_entrega_dias?: number | null;
};

/** Columnas que declara el paquete; si no declara ninguna, la fila no las trae. */
function extrasDeFila(p: PaqueteCargado, v: Record<string, string>): Partial<ProductoSeed> {
  const defs = p.config?.catalogo?.atributos ?? [];
  const modulos = p.config?.modulos;
  const atributos = Object.fromEntries(
    defs.flatMap(({ clave, tipo }) => {
      const x = v[clave]?.trim();
      if (!x) return [];
      return [[clave, tipo === "numero" ? Number(x) : tipo === "booleano" ? x === "true" : x]];
    }),
  );
  return {
    ...(defs.length ? { atributos } : {}),
    ...(modulos?.codigos_alternos ? { codigos: (v.codigos ?? "").split("|").map((c) => c.trim()).filter(Boolean) } : {}),
    ...(modulos?.plazo_entrega ? { plazo_entrega_dias: v.plazo_entrega_dias ? Number(v.plazo_entrega_dias) : null } : {}),
  };
}

/** RN-10.11: redondear(precio × tasa) a 2 decimales, mitad hacia arriba, en enteros (sin flotantes). */
export function convertirPrecio(precio: string, tasa: string): string {
  const [pe = "0", pd = ""] = precio.split(".");
  const [te = "0", td = ""] = tasa.split(".");
  const centavos = BigInt(pe + pd.padEnd(2, "0").slice(0, 2));
  const dec = td.padEnd(6, "0").slice(0, 6);
  const num = centavos * BigInt(te + dec);
  const escala = 10n ** 6n;
  const c = (num + escala / 2n) / escala;
  if (c === 0n) throw new Error(`el precio ${precio} × ${tasa} da 0.00 (RN-10.11)`);
  const s = c.toString().padStart(3, "0");
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}

export function productosDePaquete(p: PaqueteCargado): ProductoSeed[] {
  const tasa = p.config.tasa_conversion;
  return p.catalogo.map((f) => {
    const fila: ProductoSeed = { ...filaSchema.parse(f.valores), ...extrasDeFila(p, f.valores) };
    return tasa ? { ...fila, precio_base: convertirPrecio(fila.precio_base, tasa) } : fila;
  });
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

/** Límites de sesión de producción cuando el paquete no los declara. */
export const LIMITES_POR_DEFECTO = { sesiones_por_ip_hora: 60, sesiones_simultaneas: 20 } as const;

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
    sesiones_por_ip_hora: String(c.limites?.sesiones_por_ip_hora ?? LIMITES_POR_DEFECTO.sesiones_por_ip_hora),
    sesiones_simultaneas: String(c.limites?.sesiones_simultaneas ?? LIMITES_POR_DEFECTO.sesiones_simultaneas),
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

/** RN-10.3: la moneda de una base con cotizaciones no cambia; falla antes de tocar la base. */
export function verificarMoneda(existente: string | undefined, nueva: string, hayCotizaciones: boolean): void {
  if (hayCotizaciones && existente !== undefined && existente !== nueva) {
    throw new Error(
      `La base ya tiene cotizaciones en ${existente}; no se puede sembrar con ${nueva}. Para otra moneda levanta otra instancia.`,
    );
  }
}

export function estadoInventario(existencia: string, minima: string): "agotado" | "bajo" | "disponible" {
  const e = Number(existencia), m = Number(minima);
  return e === 0 ? "agotado" : e <= m ? "bajo" : "disponible";
}
