// Tabla única de monedas y formato regional (SPEC-10 RN-10.2, RN-10.7, RN-10.9). Sin dependencias:
// la importan el servidor, el navegador y el validador de paquetes. Solo da formato; nunca calcula montos.

export interface Moneda {
  codigo: string;
  simbolo: string;
  /** "dólar / dólares" para Paula (RN-10.8). */
  singular: string;
  plural: string;
  centavo: string;
  centavos: string;
  miles: "," | ".";
  decimales: "," | ".";
  /** "pesos mexicanos": nombre largo para la nota de precios (RN-10.10). */
  nombreNota: string;
}

const m = (
  codigo: string, simbolo: string, singular: string, plural: string, nombreNota: string,
  fraccion: "centavo" | "céntimo" = "centavo", europeo = false,
): Moneda => ({
  codigo, simbolo, singular, plural, nombreNota,
  centavo: fraccion, centavos: `${fraccion}s`,
  miles: europeo ? "." : ",", decimales: europeo ? "," : ".",
});

export const MONEDAS: Readonly<Record<string, Moneda>> = {
  USD: m("USD", "$", "dólar", "dólares", "dólares"),
  MXN: m("MXN", "$", "peso", "pesos", "pesos mexicanos"),
  GTQ: m("GTQ", "Q", "quetzal", "quetzales", "quetzales"),
  HNL: m("HNL", "L", "lempira", "lempiras", "lempiras"),
  NIO: m("NIO", "C$", "córdoba", "córdobas", "córdobas"),
  CRC: m("CRC", "₡", "colón", "colones", "colones", "céntimo", true),
  DOP: m("DOP", "RD$", "peso", "pesos", "pesos dominicanos"),
  PEN: m("PEN", "S/", "sol", "soles", "soles", "céntimo"),
  COP: m("COP", "$", "peso", "pesos", "pesos colombianos", "centavo", true),
};

export const CODIGOS_MONEDA = Object.keys(MONEDAS);
export const MONEDA_POR_DEFECTO = "USD";
export const IMPUESTO_POR_DEFECTO = "IVA";
export const ZONA_HORARIA_POR_DEFECTO = "America/El_Salvador";

export const esMonedaSoportada = (codigo: string): boolean => Object.hasOwn(MONEDAS, codigo);

/** Moneda de la tabla; un código desconocido cae en la moneda por defecto. */
export const monedaDe = (codigo: string | null | undefined): Moneda =>
  MONEDAS[codigo ?? ""] ?? MONEDAS[MONEDA_POR_DEFECTO]!;

/** "1246.67" → "$1,246.67" / "₡1.246,67". Opera sobre el string decimal, sin flotantes. */
export function formatearDinero(monto: string, codigo: string | null | undefined = MONEDA_POR_DEFECTO): string {
  const mon = monedaDe(codigo);
  const f = /^(-?)(\d+)(?:\.(\d+))?$/.exec(monto.trim());
  if (!f) return monto;
  const ent = f[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, mon.miles);
  const dec = ((f[3] ?? "") + "00").slice(0, 2);
  return `${f[1]}${mon.simbolo}${ent}${mon.decimales}${dec}`;
}

/** "Precios en pesos mexicanos (MXN)." (RN-10.10). */
export const notaPrecios = (codigo: string | null | undefined): string => {
  const mon = monedaDe(codigo);
  return `Precios en ${mon.nombreNota} (${mon.codigo}).`;
};

/** YYYY-MM-DD en la zona IANA indicada (RN-10.7). */
export const fechaEnZona = (zona: string | null | undefined, ahora: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zona || ZONA_HORARIA_POR_DEFECTO }).format(ahora);
