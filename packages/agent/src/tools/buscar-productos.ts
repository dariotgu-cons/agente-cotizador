// Tool buscar_productos (SPEC-01 RN-01.2, RN-01.6 a RN-01.9; SPEC-06 RN-06.2, RN-06.12).
import { z } from "zod";

export interface ProductoCatalogo {
  sku: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
  unidad: string;
  /** Decimal como string, ej. "9.75". */
  precio_base: string;
  cantidad_minima: string;
  multiplo: string;
  permite_decimal: boolean;
  sinonimos: string[];
  /** Nombres regionales alternativos (RN-01.13). */
  alias: string[];
  activo: boolean;
  imagen_url: string | null;
  existencia: string;
  existencia_minima: string;
}

/** Acceso a datos inyectado: debe reflejar el estado actual de la base en cada llamada (CA-01.7). */
export interface CatalogoRepo {
  listarActivos(): Promise<ProductoCatalogo[]>;
}

export interface BuscarProductosDeps {
  productos: CatalogoRepo;
  /** `max_resultados_busqueda` de la tabla configuracion. */
  maxResultados: number;
}

export const buscarProductosInput = z.object({
  consulta: z.string().trim().min(1).max(200),
  categoria: z.string().trim().min(1).max(100).optional(),
});
export type BuscarProductosInput = z.infer<typeof buscarProductosInput>;

export type EstadoInventario = "disponible" | "bajo" | "agotado";

function milesimas(v: string): bigint {
  const [ent = "0", dec = ""] = v.split(".");
  return BigInt(ent) * 1000n + BigInt((dec + "000").slice(0, 3));
}

/** RN-06.2. Aritmética entera, sin flotantes. */
export function estadoInventario(existencia: string, minima: string): EstadoInventario {
  const e = milesimas(existencia);
  if (e <= 0n) return "agotado";
  return e <= milesimas(minima) ? "bajo" : "disponible";
}

export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function puntuar(p: ProductoCatalogo, q: string, tokens: string[]): number {
  const nombre = normalizar(p.nombre);
  const sin = [...p.sinonimos, ...p.alias].map(normalizar);
  const cat = normalizar(p.categoria);
  if (sin.includes(q)) return 100;
  if (nombre.startsWith(q)) return 90;
  if (nombre.includes(q)) return 80;
  if (sin.some((s) => s.includes(q))) return 70;
  if (cat.includes(q)) return 40;
  const todo = [nombre, cat, ...sin].join(" | ");
  return tokens.every((t) => todo.includes(t)) ? 30 : 0;
}

/** Alias (texto original) que coincide con la consulta, solo si el nombre no la contiene ya (RN-01.13). */
function coincidenciaAlias(p: ProductoCatalogo, q: string): string | undefined {
  if (normalizar(p.nombre).includes(q)) return undefined;
  return p.alias.find((a) => normalizar(a) === q) ?? p.alias.find((a) => normalizar(a).includes(q));
}

export interface ResultadoProducto {
  sku: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
  unidad: string;
  precio_unitario: string;
  cantidad_minima: string;
  multiplo: string;
  permite_decimal: boolean;
  imagen_url: string | null;
  estado_inventario: EstadoInventario;
  /** Alias regional que coincidio con la consulta (RN-01.13). */
  coincidio_alias?: string;
}

export interface BuscarProductosOutput {
  resultados: ResultadoProducto[];
  categorias_disponibles: string[];
}

export async function buscarProductos(deps: BuscarProductosDeps, raw: unknown): Promise<BuscarProductosOutput> {
  const { consulta, categoria } = buscarProductosInput.parse(raw);
  const activos = (await deps.productos.listarActivos()).filter((p) => p.activo); // RN-01.2
  const categorias = [...new Set(activos.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, "es"));
  const q = normalizar(consulta);
  const tokens = q.split(" ");
  const cat = categoria ? normalizar(categoria) : null;

  const resultados = activos
    .filter((p) => cat === null || normalizar(p.categoria) === cat)
    .map((p) => ({ p, score: puntuar(p, q, tokens) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.sku.localeCompare(b.p.sku))
    .slice(0, deps.maxResultados)
    .map(({ p }): ResultadoProducto => {
      const alias = coincidenciaAlias(p, q);
      return {
      sku: p.sku,
      nombre: p.nombre,
      descripcion: p.descripcion,
      categoria: p.categoria,
      unidad: p.unidad,
      precio_unitario: p.precio_base,
      cantidad_minima: p.cantidad_minima,
      multiplo: p.multiplo,
      permite_decimal: p.permite_decimal,
      imagen_url: p.imagen_url,
      estado_inventario: estadoInventario(p.existencia, p.existencia_minima), // RN-06.12: sin existencia
      ...(alias ? { coincidio_alias: alias } : {}),
      };
    });

  return { resultados, categorias_disponibles: categorias };
}
