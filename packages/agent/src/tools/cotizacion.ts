// Tools de cotización (SPEC-04; SPEC-02 RN-02.10; SPEC-06 RN-06.5 a RN-06.7, RN-06.12).
// Los montos salen siempre de calcularCotizacion; los precios del modelo se ignoran (CA-04.11).
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { IMPUESTO_POR_DEFECTO, MONEDA_POR_DEFECTO } from "../monedas.js";
import { calcularCotizacion, type ReglaPrecio } from "../pricing.js";
import { estadoInventario, type CatalogoRepo, type EstadoInventario, type ProductoCatalogo } from "./buscar-productos.js";

export interface LineaGuardada {
  sku: string;
  cantidad: number;
  /** Congelado al agregar (RN-02.1). */
  precio_unitario: string;
  nombre: string;
  unidad: string;
  sujeto_disponibilidad: boolean;
}

export interface Borrador {
  lineas: LineaGuardada[];
  cliente_id: string | null;
  /** Presente si la cotización de la conversación ya se finalizó: queda de solo lectura (RN-03.6, RN-04.6). */
  finalizada?: { folio: string; token_publico: string; total: string };
}

/** Persistencia inyectada, siempre por conversación. */
export interface CotizacionRepo {
  obtenerBorrador(conversacionId: string): Promise<Borrador | null>;
  /** Crea el borrador si no existe; con lista vacía lo descarta (RN-02.10). Nunca toca una cotización finalizada. */
  guardarLineas(conversacionId: string, lineas: LineaGuardada[]): Promise<void>;
  registrarCliente(conversacionId: string, nombre: string, empresa: string | null): Promise<string>;
  guardarCorreo(conversacionId: string, correo: string): Promise<void>;
  /** Asigna folio COT-AAAA-NNNN consecutivo por año y deja estado `enviada`. */
  finalizar(
    conversacionId: string,
    datos: { token_publico: string; vigente_hasta: string; subtotal_neto: string; iva: string; total: string },
  ): Promise<{ folio: string }>;
  marcarEscalada(conversacionId: string, motivo: string): Promise<void>;
}

export interface CotizacionDeps {
  conversacionId: string;
  catalogo: CatalogoRepo;
  cotizaciones: CotizacionRepo;
  reglas: () => Promise<ReglaPrecio[]>;
  config: {
    iva_pct: string;
    /** ISO 4217 e impuesto de la instancia (SPEC-10); por defecto `MONEDA_POR_DEFECTO` / `IMPUESTO_POR_DEFECTO`. */
    moneda?: string;
    impuesto_nombre?: string;
    max_lineas: number;
    max_alternativas_agotado: number;
    vigencia_dias: number;
    public_base_url: string;
  };
  /** YYYY-MM-DD en la zona horaria de la instancia (RN-10.7). */
  hoy: () => string;
  /** Módulo `plazo_entrega` activo (RN-08.22). */
  plazoEntrega?: boolean;
  /** Abre el campo de correo en pantalla; el servidor, no el modelo, emite el evento (RN-04.15). */
  solicitarCorreo?: (motivo: "cotizacion" | "escalamiento") => Promise<string | null>;
}

export interface Totales {
  subtotal_neto: string;
  iva: string;
  total: string;
}

/** Cantidad en milésimas (bigint), sin flotantes en la comparación. */
const milesimas = (v: string | number): bigint => {
  const s = typeof v === "number" ? v.toFixed(3) : v;
  const [ent = "0", dec = ""] = s.split(".");
  return BigInt(ent) * 1000n + BigInt((dec + "000").slice(0, 3));
};

const cantidadSchema = z.number().finite().nonnegative();

// z.object descarta claves desconocidas, como `precio` (CA-04.11).
export const agregarItemInput = z.object({
  sku: z.string().trim().min(1).max(50),
  cantidad: cantidadSchema.refine((n) => n > 0, "cantidad debe ser mayor a 0"),
  modo: z.enum(["sumar", "reemplazar"]).optional(),
  aceptar_sujeto_disponibilidad: z.boolean().optional(),
});

export const actualizarItemInput = z.object({
  sku: z.string().trim().min(1).max(50),
  cantidad: cantidadSchema,
  aceptar_sujeto_disponibilidad: z.boolean().optional(),
});

export const registrarClienteInput = z.object({
  nombre: z.string().trim().min(1).max(120),
  empresa: z.string().trim().min(1).max(120).optional(),
});

export const correoSchema = z.string().trim().max(254).email();

/** Pide el correo con `leer` y reintenta mientras sea inválido; vacío = omitir (null). */
export async function leerCorreoValido(
  leer: () => Promise<string>,
  avisar: (mensaje: string) => void,
  maxIntentos = 3,
): Promise<string | null> {
  for (let i = 0; i < maxIntentos; i++) {
    const c = (await leer()).trim();
    if (c === "") return null;
    const r = correoSchema.safeParse(c);
    if (r.success) return r.data;
    avisar("Ese correo no parece válido. Revisa el formato (ej. nombre@dominio.com) o déjalo vacío para omitir.");
  }
  return null;
}

// `correo` (el dictado) no exige formato aquí: uno inválido abre el campo en vez de dar error (RN-03.15).
export const pedirCorreoInput = z.object({
  motivo: z.enum(["cotizacion", "escalamiento"]),
  correo: z.string().max(254).optional(),
});
export const escalarInput = z.object({ motivo: z.string().trim().min(1).max(500) });
const vacio = z.object({});

export type MotivoRechazo =
  | "producto_no_encontrado"
  | "cantidad_minima"
  | "multiplo_invalido"
  | "cantidad_no_entera"
  | "cantidad_invalida"
  | "excede_existencia"
  | "limite_lineas"
  | "ya_en_cotizacion"
  | "cotizacion_finalizada";

export interface LineaSalida {
  sku: string;
  nombre: string;
  unidad: string;
  cantidad: number;
  precio_unitario: string;
  bruto: string;
  pct_descuento: string;
  descuento: string;
  neto: string;
  sujeto_disponibilidad: boolean;
}

export interface Alternativa {
  sku: string;
  nombre: string;
  unidad: string;
  precio_unitario: string;
}

const CERO: Totales = { subtotal_neto: "0.00", iva: "0.00", total: "0.00" };

async function calcular(deps: CotizacionDeps, lineas: LineaGuardada[]): Promise<{ lineas: LineaSalida[]; totales: Totales }> {
  if (lineas.length === 0) return { lineas: [], totales: CERO };
  const r = calcularCotizacion(
    lineas.map((l) => ({ sku: l.sku, cantidad: l.cantidad, precio_unitario: l.precio_unitario })),
    await deps.reglas(),
    { iva_pct: deps.config.iva_pct },
    deps.hoy(),
  );
  return {
    lineas: r.lineas.map((c, i) => ({
      ...c,
      nombre: lineas[i]!.nombre,
      unidad: lineas[i]!.unidad,
      sujeto_disponibilidad: lineas[i]!.sujeto_disponibilidad,
    })),
    totales: { subtotal_neto: r.subtotal_neto, iva: r.iva, total: r.total },
  };
}

type Validacion =
  | { ok: true; sujeto: boolean; plazo?: number }
  | { ok: false; motivo: MotivoRechazo; extra?: Record<string, unknown> };

/** RN-08.22: el plazo solo viaja con el módulo activo y si el producto lo tiene. */
function plazoDe(deps: CotizacionDeps, p: ProductoCatalogo): number | undefined {
  return deps.plazoEntrega && p.plazo_entrega_dias != null ? p.plazo_entrega_dias : undefined;
}
function plazoExtra(deps: CotizacionDeps, p: ProductoCatalogo): { plazo_entrega_dias?: number } {
  const d = plazoDe(deps, p);
  return d === undefined ? {} : { plazo_entrega_dias: d };
}

/** Validaciones de SPEC-04 y SPEC-06 sobre la cantidad final de la línea. */
async function validarCantidad(
  deps: CotizacionDeps,
  p: ProductoCatalogo,
  cantidad: number,
  aceptar: boolean,
): Promise<Validacion> {
  // Exactitud en milésimas: más de 3 decimales no es una cantidad válida.
  if (Math.abs(cantidad * 1000 - Math.round(cantidad * 1000)) > 1e-6) return { ok: false, motivo: "cantidad_invalida" };
  const c = BigInt(Math.round(cantidad * 1000));
  if (!p.permite_decimal && !Number.isInteger(cantidad)) return { ok: false, motivo: "cantidad_no_entera" };
  if (c < milesimas(p.cantidad_minima)) return { ok: false, motivo: "cantidad_minima", extra: { cantidad_minima: p.cantidad_minima } };
  const m = milesimas(p.multiplo);
  if (m > 0n && !(p.permite_decimal && m === 1000n) && c % m !== 0n) return { ok: false, motivo: "multiplo_invalido", extra: { multiplo: p.multiplo } };
  if (c <= milesimas(p.existencia)) return { ok: true, sujeto: false }; // RN-06.5
  if (aceptar) return { ok: true, sujeto: true, plazo: plazoDe(deps, p) }; // RN-06.6 / RN-06.7
  const estado: EstadoInventario = estadoInventario(p.existencia, p.existencia_minima);
  let alternativas: Alternativa[] = [];
  if (estado === "agotado") {
    const activos = await deps.catalogo.listarActivos();
    alternativas = activos
      .filter((a) => a.activo && a.sku !== p.sku && a.categoria === p.categoria && estadoInventario(a.existencia, a.existencia_minima) !== "agotado")
      .sort((a, b) => a.sku.localeCompare(b.sku))
      .slice(0, deps.config.max_alternativas_agotado)
      .map((a) => ({ sku: a.sku, nombre: a.nombre, unidad: a.unidad, precio_unitario: a.precio_base }));
  }
  // RN-06.12: solo estado, nunca la existencia.
  return { ok: false, motivo: "excede_existencia", extra: { estado_inventario: estado, alternativas, ...plazoExtra(deps, p) } };
}

function urlPublica(deps: CotizacionDeps, token: string): string {
  return `${deps.config.public_base_url.replace(/\/$/, "")}/c/${token}`;
}

async function buscarProducto(deps: CotizacionDeps, sku: string): Promise<ProductoCatalogo | null> {
  const activos = await deps.catalogo.listarActivos(); // sin caché (RN-06.4)
  return activos.find((p) => p.activo && p.sku === sku) ?? null;
}

function sumar(a: number, b: number): number {
  return a + b; // el resultado se valida en validarCantidad (exactitud en milésimas)
}

export async function agregarItem(deps: CotizacionDeps, raw: unknown) {
  const { sku, cantidad, modo, aceptar_sujeto_disponibilidad } = agregarItemInput.parse(raw);
  // Lecturas independientes en paralelo; la existencia se sigue leyendo sin caché (RN-06.4).
  // Las reglas se piden a la vez: `calcular` las encuentra en la caché corta (T-2.6).
  const [producto, borrador] = await Promise.all([
    buscarProducto(deps, sku),
    deps.cotizaciones.obtenerBorrador(deps.conversacionId),
    deps.reglas(),
  ]);
  if (borrador?.finalizada) {
    return { agregado: false as const, motivo: "cotizacion_finalizada" as const, folio: borrador.finalizada.folio };
  }
  if (!producto) return { agregado: false as const, motivo: "producto_no_encontrado" as const };

  const lineas = [...(borrador?.lineas ?? [])];
  const idx = lineas.findIndex((l) => l.sku === sku);

  if (idx >= 0 && !modo) return { agregado: false as const, motivo: "ya_en_cotizacion" as const }; // RN-04.4
  if (idx < 0 && lineas.length >= deps.config.max_lineas) return { agregado: false as const, motivo: "limite_lineas" as const };

  const final = idx >= 0 && modo === "sumar" ? sumar(lineas[idx]!.cantidad, cantidad) : cantidad;
  const v = await validarCantidad(deps, producto, final, aceptar_sujeto_disponibilidad ?? false);
  if (!v.ok) return { agregado: false as const, motivo: v.motivo, ...v.extra };

  const nueva: LineaGuardada = {
    sku,
    cantidad: final,
    precio_unitario: idx >= 0 ? lineas[idx]!.precio_unitario : producto.precio_base, // siempre del catálogo
    nombre: producto.nombre,
    unidad: producto.unidad,
    sujeto_disponibilidad: v.sujeto,
  };
  if (idx >= 0) lineas[idx] = nueva;
  else lineas.push(nueva);
  const calc = await calcular(deps, lineas); // calcular primero; persistir solo si no falla
  await deps.cotizaciones.guardarLineas(deps.conversacionId, lineas);
  return { agregado: true as const, linea: calc.lineas.find((l) => l.sku === sku)!, totales: calc.totales, ...(v.plazo !== undefined ? { plazo_entrega_dias: v.plazo } : {}) };
}

export async function actualizarItem(deps: CotizacionDeps, raw: unknown) {
  const { sku, cantidad, aceptar_sujeto_disponibilidad } = actualizarItemInput.parse(raw);
  const [borrador, productoActual] = await Promise.all([
    deps.cotizaciones.obtenerBorrador(deps.conversacionId),
    cantidad === 0 ? Promise.resolve(null) : buscarProducto(deps, sku), // independientes: en paralelo (RN-06.4: sin caché)
    deps.reglas(),
  ]);
  const lineas = [...(borrador?.lineas ?? [])];
  const idx = lineas.findIndex((l) => l.sku === sku);
  const rechazo = async (motivo: MotivoRechazo, extra?: Record<string, unknown>) => ({
    actualizado: false as const,
    motivo,
    ...extra,
    totales: (await calcular(deps, lineas)).totales,
  });
  if (borrador?.finalizada) return rechazo("cotizacion_finalizada", { folio: borrador.finalizada.folio });
  if (idx < 0) return rechazo("producto_no_encontrado");

  if (cantidad === 0) {
    lineas.splice(idx, 1); // si era la última, el repo descarta el borrador (RN-02.10)
  } else {
    const producto = productoActual;
    if (!producto) return rechazo("producto_no_encontrado");
    const v = await validarCantidad(deps, producto, cantidad, aceptar_sujeto_disponibilidad ?? false);
    if (!v.ok) return rechazo(v.motivo, v.extra);
    lineas[idx] = { ...lineas[idx]!, cantidad, sujeto_disponibilidad: v.sujeto };
  }
  const { totales } = await calcular(deps, lineas);
  await deps.cotizaciones.guardarLineas(deps.conversacionId, lineas);
  return { actualizado: true as const, totales };
}

export async function verCotizacion(deps: CotizacionDeps, raw: unknown = {}) {
  vacio.parse(raw ?? {});
  const [borrador] = await Promise.all([deps.cotizaciones.obtenerBorrador(deps.conversacionId), deps.reglas()]);
  const calc = await calcular(deps, borrador?.lineas ?? []);
  const regional = { moneda: deps.config.moneda ?? MONEDA_POR_DEFECTO, impuesto_nombre: deps.config.impuesto_nombre ?? IMPUESTO_POR_DEFECTO };
  return borrador?.finalizada ? { ...calc, ...regional, folio: borrador.finalizada.folio } : { ...calc, ...regional };
}

export async function registrarCliente(deps: CotizacionDeps, raw: unknown) {
  const { nombre, empresa } = registrarClienteInput.parse(raw);
  const cliente_id = await deps.cotizaciones.registrarCliente(deps.conversacionId, nombre, empresa ?? null);
  return { cliente_id };
}

export async function pedirCorreo(deps: CotizacionDeps, raw: unknown) {
  const { motivo, correo: dictado } = pedirCorreoInput.parse(raw);
  const oido = correoSchema.safeParse(dictado);
  // Dictado válido: se guarda sin abrir el campo (RN-03.15, DEC-64).
  const correo = oido.success ? oido.data : deps.solicitarCorreo ? await deps.solicitarCorreo(motivo) : null;
  if (!correo) return { omitido: true as const };
  const valido = correoSchema.safeParse(correo);
  if (!valido.success) return { omitido: true as const, correo_invalido: true as const };
  await deps.cotizaciones.guardarCorreo(deps.conversacionId, valido.data);
  return { correo: valido.data };
}

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export async function finalizarCotizacion(deps: CotizacionDeps, raw: unknown = {}) {
  vacio.parse(raw ?? {});
  const [borrador] = await Promise.all([deps.cotizaciones.obtenerBorrador(deps.conversacionId), deps.reglas()]);
  // Repetir la llamada (p. ej. tras una interrupción) no es un fallo: devuelve la ya guardada.
  if (borrador?.finalizada) {
    const { folio, total, token_publico } = borrador.finalizada;
    return { finalizada: true as const, folio, total, url: urlPublica(deps, token_publico) };
  }
  if (!borrador || borrador.lineas.length === 0) return { finalizada: false as const, motivo: "sin_lineas" as const };
  if (!borrador.cliente_id) return { finalizada: false as const, motivo: "falta_nombre" as const }; // RN-04.6
  const { totales } = await calcular(deps, borrador.lineas);
  const token_publico = randomBytes(16).toString("base64url"); // 22 caracteres
  const { folio } = await deps.cotizaciones.finalizar(deps.conversacionId, {
    token_publico,
    vigente_hasta: sumarDias(deps.hoy(), deps.config.vigencia_dias),
    ...totales,
  }); // no toca existencias (RN-06.3)
  return {
    finalizada: true as const,
    folio,
    total: totales.total,
    url: urlPublica(deps, token_publico),
  };
}

export async function escalarAHumano(deps: CotizacionDeps, raw: unknown) {
  const { motivo } = escalarInput.parse(raw);
  await deps.cotizaciones.marcarEscalada(deps.conversacionId, motivo);
  return { escalada: true as const };
}
