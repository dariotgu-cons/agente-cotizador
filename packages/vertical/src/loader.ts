import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./csv.js";
import { MONEDAS_SOPORTADAS, verticalSchema, type VerticalConfig } from "./schema.js";

export const VERTICALES_DIR = fileURLToPath(new URL("../../../verticales/", import.meta.url));

export interface ErrorPaquete {
  archivo: string;
  fila?: number;
  campo?: string;
  mensaje: string;
}

export interface FilaCatalogo {
  fila: number;
  valores: Record<string, string>;
}

export interface PaqueteCargado {
  id: string;
  config: VerticalConfig;
  catalogo: FilaCatalogo[];
  tramos: FilaCatalogo[];
  compatibilidades: FilaCatalogo[];
  dominio: string;
  /** Carpetas donde buscar archivos: primero la variante, luego la base (RN-08.5). */
  carpetas: string[];
}

export function listarPaquetes(root = VERTICALES_DIR): string[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
    .map((d) => d.name)
    .sort();
}

const BASE_COLS = [
  "sku", "nombre", "descripcion", "categoria", "unidad", "precio_base", "cantidad_minima", "multiplo",
  "permite_decimal", "sinonimos", "existencia", "existencia_minima", "imagen_url",
];

function merge(base: unknown, over: unknown): unknown {
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isObj(base) || !isObj(over)) return over;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = k in base ? merge(base[k], v) : v;
  return out;
}

function readJson(path: string, archivo: string, errores: ErrorPaquete[]): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    errores.push({ archivo, mensaje: `JSON inválido: ${(e as Error).message}` });
    return undefined;
  }
}

function leerCsv(carpetas: string[], nombre: string, errores: ErrorPaquete[], obligatorio: boolean) {
  const dir = carpetas.find((c) => existsSync(join(c, nombre)));
  if (!dir) {
    if (obligatorio) errores.push({ archivo: nombre, mensaje: "archivo obligatorio no encontrado" });
    return undefined;
  }
  const [header, ...rows] = parseCsv(readFileSync(join(dir, nombre), "utf8").replace(/^\uFEFF/, ""));
  if (!header) {
    errores.push({ archivo: nombre, mensaje: "archivo vacío" });
    return undefined;
  }
  return {
    cols: header.cells.map((c) => c.trim()),
    filas: rows.map((r) => ({
      fila: r.line,
      valores: Object.fromEntries(header.cells.map((h, i) => [h.trim(), r.cells[i] ?? ""])),
    })),
  };
}

const DOS_DEC = /^\d+(\.\d{1,2})?$/;

/** RN-08.4: cifras con símbolo de moneda o con 2 decimales. */
const MONTO = /(?:RD\$|C\$|[$₡Q]|\bL|S\/)\s?\d|\b\d+[.,]\d{2}\b/;

export function validarPaquete(id: string, root = VERTICALES_DIR): { errores: ErrorPaquete[]; paquete?: PaqueteCargado } {
  const errores: ErrorPaquete[] = [];
  const dir = join(root, id);
  if (!existsSync(join(dir, "vertical.json"))) {
    errores.push({
      archivo: "vertical.json",
      mensaje: `el paquete "${id}" no existe. Disponibles: ${listarPaquetes(root).join(", ") || "(ninguno)"}`,
    });
    return { errores };
  }

  const raw = readJson(join(dir, "vertical.json"), "vertical.json", errores) as Record<string, unknown> | undefined;
  if (raw === undefined) return { errores };
  const carpetas = [dir];
  let merged: unknown = raw;
  let baseMoneda: string | undefined;
  const extiende = typeof raw.extiende === "string" ? raw.extiende : null;
  if (extiende) {
    const baseDir = join(root, extiende);
    if (!existsSync(join(baseDir, "vertical.json"))) {
      errores.push({ archivo: "vertical.json", campo: "extiende", mensaje: `el paquete base "${extiende}" no existe` });
      return { errores };
    }
    const baseRaw = readJson(join(baseDir, "vertical.json"), `${extiende}/vertical.json`, errores) as
      | Record<string, any>
      | undefined;
    if (baseRaw === undefined) return { errores };
    if (baseRaw.extiende) {
      errores.push({ archivo: "vertical.json", campo: "extiende", mensaje: "una variante no puede extender otra variante" });
    }
    carpetas.push(baseDir);
    merged = merge(baseRaw, raw);
    baseMoneda = baseRaw.region?.moneda;
  }

  const parsed = verticalSchema.safeParse(merged);
  if (!parsed.success) {
    for (const i of parsed.error.issues) {
      const campo = i.path.join(".");
      const clave = i.code === "unrecognized_keys" ? ` ${i.keys.join(", ")}` : "";
      errores.push({
        archivo: "vertical.json",
        campo: campo || undefined,
        mensaje: i.code === "unrecognized_keys" ? `clave desconocida:${clave}` : i.message,
      });
    }
    return { errores };
  }
  const config = parsed.data;
  if (config.id !== id) errores.push({ archivo: "vertical.json", campo: "id", mensaje: `debe ser "${id}"` });
  if (!(MONEDAS_SOPORTADAS as readonly string[]).includes(config.region.moneda)) {
    errores.push({
      archivo: "vertical.json",
      campo: "region.moneda",
      mensaje: `moneda "${config.region.moneda}" fuera de la tabla (${MONEDAS_SOPORTADAS.join(", ")})`,
    });
  }
  if (extiende && baseMoneda && baseMoneda !== config.region.moneda && !config.tasa_conversion) {
    errores.push({ archivo: "vertical.json", campo: "tasa_conversion", mensaje: "una variante con otra moneda exige tasa_conversion" });
  }
  if (config.tasa_conversion !== null && Number(config.tasa_conversion) <= 0) {
    errores.push({ archivo: "vertical.json", campo: "tasa_conversion", mensaje: "debe ser mayor que 0" });
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: config.region.zona_horaria });
  } catch {
    errores.push({ archivo: "vertical.json", campo: "region.zona_horaria", mensaje: "zona horaria IANA inválida" });
  }

  let skuRe: RegExp | undefined;
  try {
    skuRe = new RegExp(config.catalogo.formato_sku);
  } catch {
    errores.push({ archivo: "vertical.json", campo: "catalogo.formato_sku", mensaje: "expresión regular inválida" });
  }

  const existeArchivo = (rel: string) => carpetas.some((c) => existsSync(join(c, rel)));
  if (!existeArchivo(config.marca.logo)) {
    errores.push({ archivo: "vertical.json", campo: "marca.logo", mensaje: `imagen no encontrada: ${config.marca.logo}` });
  }

  // Catálogo (RN-08.3)
  const cat = leerCsv(carpetas, "catalogo.csv", errores, true);
  const atributos = config.catalogo.atributos;
  const extra = [
    ...atributos.map((a) => a.clave),
    ...(config.modulos.codigos_alternos ? ["codigos"] : []),
    ...(config.modulos.plazo_entrega ? ["plazo_entrega_dias"] : []),
  ];
  if (cat) {
    const permitidas = new Set([...BASE_COLS, ...extra]);
    for (const c of cat.cols) {
      if (!permitidas.has(c)) errores.push({ archivo: "catalogo.csv", fila: 1, campo: c, mensaje: "columna no declarada en el paquete" });
    }
    for (const c of [...BASE_COLS, ...extra]) {
      if (!cat.cols.includes(c)) errores.push({ archivo: "catalogo.csv", fila: 1, campo: c, mensaje: "falta la columna" });
    }
    const vistos = new Map<string, number>();
    for (const { fila, valores: v } of cat.filas) {
      const err = (campo: string, mensaje: string) => errores.push({ archivo: "catalogo.csv", fila, campo, mensaje });
      if (!v.sku) err("sku", "vacío");
      else {
        if (skuRe && !skuRe.test(v.sku)) err("sku", `"${v.sku}" no cumple formato_sku ${config.catalogo.formato_sku}`);
        const previa = vistos.get(v.sku);
        if (previa !== undefined) err("sku", `"${v.sku}" repetido (ya está en la fila ${previa})`);
        else vistos.set(v.sku, fila);
      }
      if (!v.nombre) err("nombre", "vacío");
      if (!v.categoria) err("categoria", "vacío");
      if (!config.catalogo.unidades.includes(v.unidad ?? "")) {
        err("unidad", `"${v.unidad}" no está en unidades permitidas (${config.catalogo.unidades.join(", ")})`);
      }
      const precio = v.precio_base ?? "";
      if (!DOS_DEC.test(precio)) err("precio_base", `"${precio}" debe tener máximo 2 decimales`);
      else if (Number(precio) <= 0) err("precio_base", "debe ser mayor que 0");
      for (const c of ["cantidad_minima", "multiplo", "existencia", "existencia_minima"]) {
        if (!/^\d+(\.\d+)?$/.test(v[c] ?? "")) err(c, `"${v[c]}" no es un número`);
      }
      if (!["true", "false"].includes(v.permite_decimal ?? "")) err("permite_decimal", "debe ser true o false");
      if (!v.imagen_url) err("imagen_url", "vacío");
      else if (!/^(\/|https?:)/.test(v.imagen_url) && !existeArchivo(v.imagen_url)) {
        err("imagen_url", `imagen no encontrada: ${v.imagen_url}`);
      }
      for (const a of atributos) {
        const val = v[a.clave] ?? "";
        if (val === "") continue;
        if (a.tipo === "numero" && !/^-?\d+(\.\d+)?$/.test(val)) err(a.clave, `"${val}" no es un número`);
        if (a.tipo === "booleano" && !["true", "false"].includes(val)) err(a.clave, `"${val}" debe ser true o false`);
      }
      if (config.modulos.plazo_entrega && v.plazo_entrega_dias && !/^\d+$/.test(v.plazo_entrega_dias)) {
        err("plazo_entrega_dias", `"${v.plazo_entrega_dias}" debe ser un entero`);
      }
    }
  }

  const tramos = leerCsv(carpetas, "reglas-precio.csv", errores, false);
  const compat = leerCsv(carpetas, "compatibilidades.csv", errores, false);
  if (compat && !config.modulos.compatibilidad_vehicular) {
    errores.push({ archivo: "compatibilidades.csv", mensaje: "solo se permite con el módulo compatibilidad_vehicular" });
  }

  // dominio.md y guion
  const dominioDir = carpetas.find((c) => existsSync(join(c, "dominio.md")));
  let dominio = "";
  if (!dominioDir) errores.push({ archivo: "dominio.md", mensaje: "archivo obligatorio no encontrado" });
  else {
    dominio = readFileSync(join(dominioDir, "dominio.md"), "utf8");
    dominio.split(/\r?\n/).forEach((linea, i) => {
      const m = MONTO.exec(linea);
      if (m) errores.push({ archivo: "dominio.md", fila: i + 1, mensaje: `contiene un monto ("${m[0].trim()}"); los precios solo salen del catálogo (RN-08.4)` });
    });
  }
  if (!existeArchivo("guion-ensayo.md")) errores.push({ archivo: "guion-ensayo.md", mensaje: "archivo obligatorio no encontrado" });

  if (errores.length) return { errores };
  return {
    errores,
    paquete: {
      id,
      config,
      catalogo: cat?.filas ?? [],
      tramos: tramos?.filas ?? [],
      compatibilidades: compat?.filas ?? [],
      dominio,
      carpetas,
    },
  };
}

/** RN-08.1: carga el paquete o detiene el arranque con archivo, fila y campo. */
export function cargarVertical(id = "construccion", root = VERTICALES_DIR): PaqueteCargado {
  const { errores, paquete } = validarPaquete(id, root);
  if (!paquete) {
    const detalle = errores
      .map((e) => `${e.archivo}${e.fila ? ` fila ${e.fila}` : ""}${e.campo ? ` campo ${e.campo}` : ""}: ${e.mensaje}`)
      .join("\n");
    throw new Error(`Paquete de industria "${id}" inválido:\n${detalle}`);
  }
  return paquete;
}
