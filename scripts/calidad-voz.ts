// T-2.6: resume docs/calidad-voz/metricas.jsonl y compara con las metas de producto.md.
// Uso: pnpm calidad-voz [ruta.jsonl]
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const META_LATENCIA_MS = 1500; // primera respuesta < 1.5 s
const META_DURACION_S = 180; // cotización < 3 min
const MIN_CONVERSACIONES = 10;

interface Reg { sessionId: string; duracion_s: number; latencias_ms: number[] }

export const mediana = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export function resumir(regs: Reg[]) {
  const medLat = mediana(regs.flatMap((r) => r.latencias_ms));
  const medDur = mediana(regs.map((r) => r.duracion_s));
  return {
    conversaciones: regs.length,
    medianaLatenciaMs: medLat,
    medianaDuracionS: medDur,
    cumpleLatencia: medLat !== null && medLat < META_LATENCIA_MS,
    cumpleDuracion: medDur !== null && medDur < META_DURACION_S,
    cumpleCantidad: regs.length >= MIN_CONVERSACIONES,
  };
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const ruta = process.argv[2] ?? resolve(import.meta.dirname, "../docs/calidad-voz/metricas.jsonl");
  let texto = "";
  try { texto = readFileSync(ruta, "utf8"); } catch { /* sin archivo: sin conversaciones */ }
  const regs = texto.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Reg);
  const r = resumir(regs);
  const ok = (b: boolean) => (b ? "CUMPLE" : "NO CUMPLE");
  console.log("| # | sesión | duración (s) | mediana latencia (ms) |\n|---|---|---|---|");
  regs.forEach((g, i) => console.log(`| ${i + 1} | ${g.sessionId.slice(0, 8)} | ${g.duracion_s} | ${mediana(g.latencias_ms) ?? "-"} |`));
  console.log(`\nConversaciones: ${r.conversaciones}/${MIN_CONVERSACIONES} ${ok(r.cumpleCantidad)}`);
  console.log(`Mediana de latencia: ${r.medianaLatenciaMs ?? "-"} ms (meta < ${META_LATENCIA_MS}) ${ok(r.cumpleLatencia)}`);
  console.log(`Mediana de duración: ${r.medianaDuracionS ?? "-"} s (meta < ${META_DURACION_S}) ${ok(r.cumpleDuracion)}`);
}
