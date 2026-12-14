// Motor de precios (SPEC-02). Función pura; dinero en centavos enteros (bigint), sin flotantes.

export interface ItemCotizacion {
  sku: string;
  cantidad: number;
  /** Precio unitario congelado, decimal como string, ej. "9.75" (RN-02.1). */
  precio_unitario: string;
}

export interface ReglaPrecio {
  sku: string;
  tipo: "volumen";
  cantidad_min: number;
  /** Fracción decimal como string, ej. "0.05". */
  pct: string;
  activa: boolean;
  /** YYYY-MM-DD o null (sin límite). */
  vigente_desde: string | null;
  vigente_hasta: string | null;
}

export interface ConfigPrecios {
  iva_pct: string;
}

export interface LineaCalculada {
  sku: string;
  cantidad: number;
  precio_unitario: string;
  bruto: string;
  pct_descuento: string;
  descuento: string;
  neto: string;
}

export interface ResultadoCotizacion {
  lineas: LineaCalculada[];
  subtotal_neto: string;
  iva: string;
  total: string;
}

const SCALE = 6; // decimales soportados en porcentajes
const PCT_DEN = 10n ** BigInt(SCALE);

function parseDecimal(s: string, scale: number): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) throw new Error(`Decimal inválido: ${s}`);
  const frac = m[2] ?? "";
  if (/[1-9]/.test(frac.slice(scale))) throw new Error(`Demasiados decimales: ${s}`);
  return BigInt(m[1]! + frac.padEnd(scale, "0").slice(0, scale));
}

/** Divide num/den (positivos) redondeando mitad hacia arriba. */
function divRound(num: bigint, den: bigint): bigint {
  return (num * 2n + den) / (den * 2n);
}

function fmt(cents: bigint): string {
  const s = cents.toString().padStart(3, "0");
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}

function fmtPct(p: bigint): string {
  if (p === 0n) return "0";
  const s = p.toString().padStart(SCALE + 1, "0");
  const frac = s.slice(-SCALE).replace(/0+$/, "");
  return frac ? `${s.slice(0, -SCALE)}.${frac}` : s.slice(0, -SCALE);
}

/** Redondea un decimal (string) a 2 decimales, mitad hacia arriba (RN-02.5). */
export function redondearMitadArriba(valor: string): string {
  return fmt(divRound(parseDecimal(valor, 6), 10n ** 4n));
}

/** Cantidad (hasta 3 decimales) a milésimas enteras; el cálculo posterior no usa flotantes. */
function cantidadAMilesimas(c: number): bigint {
  const m = Math.round(c * 1000);
  if (!Number.isFinite(c) || c <= 0 || Math.abs(c * 1000 - m) > 1e-6) throw new Error("Cantidad inválida");
  return BigInt(m);
}

function reglaAplica(r: ReglaPrecio, fecha: string): boolean {
  if (!r.activa || r.tipo !== "volumen") return false;
  if (r.vigente_desde && fecha < r.vigente_desde) return false;
  if (r.vigente_hasta && fecha > r.vigente_hasta) return false;
  return true;
}

/** RN-02.7: recalcula todo desde cero. `fecha` es YYYY-MM-DD (zona horaria de la instancia, RN-10.7). */
export function calcularCotizacion(
  items: ItemCotizacion[],
  reglas: ReglaPrecio[],
  config: ConfigPrecios,
  fecha: string,
): ResultadoCotizacion {
  let subtotal = 0n;
  const lineas = items.map((it): LineaCalculada => {
    const cant = cantidadAMilesimas(it.cantidad);
    const unit = parseDecimal(it.precio_unitario, 2);
    // cantidad (milésimas) × precio (centavos) → centavos, mitad hacia arriba (RN-02.5).
    const bruto = divRound(cant * unit, 1000n);
    // RN-02.2: solo el tramo con mayor cantidad_min <= cantidad, sin acumular.
    let pct = 0n;
    let best = -1;
    for (const r of reglas) {
      if (r.sku === it.sku && reglaAplica(r, fecha) && BigInt(Math.round(r.cantidad_min * 1000)) <= cant && r.cantidad_min > best) {
        best = r.cantidad_min;
        pct = parseDecimal(r.pct, SCALE);
      }
    }
    const desc = divRound(bruto * pct, PCT_DEN);
    const neto = bruto - desc;
    subtotal += neto;
    return {
      sku: it.sku,
      cantidad: it.cantidad,
      precio_unitario: fmt(unit),
      bruto: fmt(bruto),
      pct_descuento: fmtPct(pct),
      descuento: fmt(desc),
      neto: fmt(neto),
    };
  });
  const iva = divRound(subtotal * parseDecimal(config.iva_pct, SCALE), PCT_DEN);
  return { lineas, subtotal_neto: fmt(subtotal), iva: fmt(iva), total: fmt(subtotal + iva) };
}
