// Vigencia de una cotización emitida, común al panel y a la página pública (RN-02.9, RN-05.11, DEC-48).
import { fechaEnZona } from "@paula/agent";
import type { EstadoEmitida } from "@paula/db";

/** YYYY-MM-DD en la zona horaria de la instancia, la misma fecha con la que Paula emite (RN-10.7). */
export const hoyEnZona = fechaEnZona;

/** `vencida` se deriva de la fecha, también en las ya aceptadas (DEC-50). */
export const estadoEfectivo = (c: { estado: EstadoEmitida; vigente_hasta: string | null }, hoy: string): EstadoEmitida =>
  c.vigente_hasta && c.vigente_hasta < hoy ? "vencida" : c.estado;
