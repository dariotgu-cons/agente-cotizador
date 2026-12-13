import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export const CSV_PATH = fileURLToPath(new URL("./catalogo.csv", import.meta.url));

/** Minimal RFC-4180 parser (quoted fields, "" escapes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const bool = z.enum(["true", "false"]).transform((v) => v === "true");
const decimal = z.string().regex(/^\d+(\.\d{1,2})?$/);

const filaSchema = z.object({
  sku: z.string().regex(/^[A-Z]{3}-\d{3}$/),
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

export function loadCatalogo(path = CSV_PATH): ProductoSeed[] {
  const [header, ...rows] = parseCsv(readFileSync(path, "utf8"));
  if (!header) throw new Error("catalogo.csv vacío");
  return rows.map((r) => filaSchema.parse(Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""]))));
}

/** Tramos de volumen semilla (SPEC-02). pct como fracción decimal. */
export const TRAMOS: Record<string, { cantidadMin: string; pct: string }[]> = {
  "CEM-001": [{ cantidadMin: "20", pct: "0.0500" }, { cantidadMin: "100", pct: "0.0800" }],
  "ACE-001": [{ cantidadMin: "20", pct: "0.0300" }, { cantidadMin: "50", pct: "0.0700" }],
  "BLO-001": [{ cantidadMin: "500", pct: "0.0600" }, { cantidadMin: "1000", pct: "0.1000" }],
};

/** Parámetros de las specs que viven en la tabla `configuracion`. */
export const CONFIG: Record<string, string> = {
  nombre_empresa: "Materiales Horizonte", // DEC-10
  moneda: "USD",
  iva_pct: "0.13",
  vigencia_dias: "15",
  max_resultados_busqueda: "5",
  max_lineas: "20",
  max_tarjetas_sugeridas: "3",
  max_alternativas_agotado: "2",
  voz_paula: "Kore",
  silencio_seg: "10",
  duracion_max_min: "15",
  sesiones_por_ip_hora: "5",
  sesiones_simultaneas: "3",
  umbral_voz: "500", // RN-03.21
  espera_tool_ms: "1500", // RN-03.23
  contacto_telefono: "+503 2200-0000",
  contacto_correo: "ventas.materialeshorizonte@yopmail.com", // DEC-30
  sesion_horas: "8",
  max_intentos_login: "5",
  bloqueo_minutos: "15",
  max_imagen_mb: "2",
  unidades_permitidas: "unidad,saco,metro,m²,m³,galón,caja",
};

export function estadoInventario(existencia: string, minima: string): "agotado" | "bajo" | "disponible" {
  const e = Number(existencia), m = Number(minima);
  return e === 0 ? "agotado" : e <= m ? "bajo" : "disponible";
}
