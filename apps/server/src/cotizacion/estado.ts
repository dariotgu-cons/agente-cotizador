// Vigencia de una cotización emitida, común al panel y a la página pública (RN-02.9, RN-05.11, DEC-48).
import type { EstadoEmitida } from "@paula/db";

/** YYYY-MM-DD en America/El_Salvador, la misma fecha con la que Paula emite. */
export const hoyElSalvador = (ahora = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/El_Salvador" }).format(ahora);

/** `vencida` se deriva de la fecha; una cotización ya aceptada no vence. */
export const estadoEfectivo = (c: { estado: EstadoEmitida; vigente_hasta: string | null }, hoy: string): EstadoEmitida =>
  c.estado === "enviada" && c.vigente_hasta && c.vigente_hasta < hoy ? "vencida" : c.estado;
