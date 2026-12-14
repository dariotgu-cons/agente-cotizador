// Tool buscar_productos (SPEC-01 RN-01.2, RN-01.6 a RN-01.9; SPEC-06 RN-06.2, RN-06.12).
import { z } from "zod";
import { imagenProducto } from "../imagen-producto.js";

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
  activo: boolean;
  imagen_url: string | null;
  existencia: string;
  existencia_minima: string;
  /** Ficha técnica (RN-08.14): clave de atributo -> valor. */
  atributos?: Record<string, string | number | boolean>;
  /** Números de parte, OEM y equivalencias (RN-08.17). */
  codigos?: string[];
  /** Días hábiles de entrega (RN-08.22); solo se usa con el módulo `plazo_entrega`. */
  plazo_entrega_dias?: number | null;
}

/** Atributo declarado por el paquete de industria (RN-08.14). */
export interface AtributoDef {
  clave: string;
  etiqueta: string;
  tipo: "texto" | "numero" | "booleano";
  buscable: boolean;
  para_modelo: boolean;
}

/** Acceso a datos inyectado: debe reflejar el estado actual de la base en cada llamada (CA-01.7). */
export interface CatalogoRepo {
  listarActivos(): Promise<ProductoCatalogo[]>;
}

export interface BuscarProductosDeps {
  productos: CatalogoRepo;
  /** `max_resultados_busqueda` de la tabla configuracion. */
  maxResultados: number;
  /** Atributos declarados por el paquete (RN-08.14); sin ellos no se buscan ni se devuelven. */
  atributos?: AtributoDef[];
  /** Módulo `codigos_alternos` activo (RN-08.17). */
  codigosAlternos?: boolean;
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

/** Palabras vacías que no sirven para buscar (consultas habladas de varias palabras). */
const VACIAS = new Set(["para", "de", "del", "la", "el", "los", "las", "un", "una", "por", "con", "y", "o", "necesito", "quiero", "cotizar"]);

function tokensSignificativos(q: string): string[] {
  const t = q.split(" ").filter((x) => x && !VACIAS.has(x));
  return t.length > 0 ? t : q.split(" "); // si todo era vacío, usa la consulta tal cual
}

/** RN-08.17: sin espacios, guiones ni puntos, en mayúsculas. */
export function normalizarCodigo(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[\s.-]+/g, "").toUpperCase();
}

const CODIGO_MIN = 3;

/** Código que coincide exacto (normalizado) con la consulta, en su texto original (RN-08.17). */
function codigoCoincidente(p: ProductoCatalogo, consulta: string): string | undefined {
  const qc = normalizarCodigo(consulta);
  if (qc.length < CODIGO_MIN) return undefined;
  return (p.codigos ?? []).find((c) => normalizarCodigo(c) === qc);
}

/** Valores de los atributos `buscable` (RN-08.15), normalizados. */
function valoresBuscables(p: ProductoCatalogo, defs: AtributoDef[]): string[] {
  return defs
    .filter((d) => d.buscable && p.atributos?.[d.clave] !== undefined)
    .map((d) => normalizar(String(p.atributos![d.clave])));
}

function puntuar(p: ProductoCatalogo, q: string, tokens: string[], attrs: string[]): number {
  const nombre = normalizar(p.nombre);
  const sin = p.sinonimos.map(normalizar);
  const cat = normalizar(p.categoria);
  if (sin.includes(q)) return 100;
  if (nombre.startsWith(q)) return 90;
  if (attrs.includes(q)) return 90;
  if (nombre.includes(q)) return 80;
  if (sin.some((s) => s.includes(q))) return 70;
  if (attrs.some((a) => a.includes(q))) return 60;
  if (cat.includes(q)) return 40;
  const todo = [nombre, cat, ...sin, ...attrs].join(" | ");
  return tokens.every((t) => todo.includes(t)) ? 30 : 0;
}

/** Respaldo: ningún producto contiene todos los términos; puntúa por cuántos coinciden (un sinónimo exacto pesa 3). */
function puntuarParcial(p: ProductoCatalogo, tokens: string[], attrs: string[]): number {
  if (tokens.length < 2) return 0;
  const nombre = normalizar(p.nombre);
  const sin = p.sinonimos.map(normalizar);
  const todo = [nombre, normalizar(p.categoria), ...sin, ...attrs].join(" | ");
  let pts = 0;
  for (const t of tokens) pts += sin.includes(t) ? 3 : todo.includes(t) ? 1 : 0;
  return pts;
}

/** Puntaje de una coincidencia directa: sinónimo exacto o inicio del nombre; en el respaldo, un sinónimo exacto. */
const DIRECTA = 90;
const DIRECTA_PARCIAL = 3;
/** Coincidencia exacta de código: va primero (RN-08.17). */
const CODIGO_SCORE = 200;

/** Con coincidencias directas, las demás (categoría, "bloque de cemento" al pedir cemento) son productos no pedidos (RN-04.12). */
function soloDirectas<T extends { score: number }>(puntuados: T[], minimo: number): T[] {
  const directas = puntuados.filter((x) => x.score >= minimo);
  return directas.length > 0 ? directas : puntuados;
}

/** Sinónimo (texto original) que coincidió con la consulta, solo si el nombre oficial no la contiene (RN-01.6, DEC-35). */
function coincidenciaSinonimo(p: ProductoCatalogo, q: string, tokens: string[]): string | undefined {
  const nombre = normalizar(p.nombre);
  if (nombre.includes(q)) return undefined;
  const pares = p.sinonimos.map((x) => ({ x, n: normalizar(x) }));
  const hit =
    pares.find((e) => e.n === q) ??
    pares.find((e) => e.n.includes(q)) ??
    pares.find((e) => tokens.includes(e.n) && !nombre.includes(e.n));
  return hit?.x;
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
  /** Sinónimo regional que coincidió con la consulta (RN-01.6). */
  coincidio_sinonimo?: string;
  /** Solo los atributos `para_modelo` (RN-08.15). */
  atributos?: Record<string, string | number | boolean>;
  /** Código alterno que coincidió con la consulta (RN-08.17). */
  coincidio_codigo?: string;
}

export interface BuscarProductosOutput {
  resultados: ResultadoProducto[];
  categorias_disponibles: string[];
}

export async function buscarProductos(deps: BuscarProductosDeps, raw: unknown): Promise<BuscarProductosOutput> {
  const { consulta, categoria } = buscarProductosInput.parse(raw);
  const activos = (await deps.productos.listarActivos()).filter((p) => p.activo); // RN-01.2
  const categorias = [...new Set(activos.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, "es"));
  const q0 = normalizar(consulta);
  const tokens = tokensSignificativos(q0);
  const q = tokens.join(" "); // consulta sin palabras vacías
  const cat = categoria ? normalizar(categoria) : null;

  const candidatos = activos.filter((p) => cat === null || normalizar(p.categoria) === cat);
  const defs = deps.atributos ?? [];
  const attrsDe = new Map(candidatos.map((p) => [p, valoresBuscables(p, defs)] as const));
  const codigoDe = (p: ProductoCatalogo) => (deps.codigosAlternos ? codigoCoincidente(p, consulta) : undefined);
  let minimo = DIRECTA;
  let puntuados = candidatos
    .map((p) => ({ p, score: codigoDe(p) ? CODIGO_SCORE : puntuar(p, q, tokens, attrsDe.get(p)!) }))
    .filter((x) => x.score > 0);
  if (puntuados.length === 0) {
    minimo = DIRECTA_PARCIAL;
    puntuados = candidatos.map((p) => ({ p, score: puntuarParcial(p, tokens, attrsDe.get(p)!) })).filter((x) => x.score > 0);
  }
  const resultados = soloDirectas(puntuados, minimo)
    .sort((a, b) => b.score - a.score || a.p.sku.localeCompare(b.p.sku))
    .slice(0, deps.maxResultados)
    .map(({ p }): ResultadoProducto => {
      const sinonimo = coincidenciaSinonimo(p, q, tokens);
      const codigo = codigoDe(p);
      const paraModelo = defs.filter((d) => d.para_modelo && p.atributos?.[d.clave] !== undefined);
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
      imagen_url: imagenProducto(p.imagen_url, p.categoria),
      estado_inventario: estadoInventario(p.existencia, p.existencia_minima), // RN-06.12: sin existencia
      ...(sinonimo ? { coincidio_sinonimo: sinonimo } : {}),
      ...(codigo ? { coincidio_codigo: codigo } : {}),
      ...(paraModelo.length ? { atributos: Object.fromEntries(paraModelo.map((d) => [d.clave, p.atributos![d.clave]!])) } : {}),
      };
    });

  return { resultados, categorias_disponibles: categorias };
}
