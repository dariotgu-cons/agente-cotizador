/** Parámetros de SPEC-07 que viven en la tabla `configuracion`. */
export interface AdminSettings {
  sesion_horas: number;
  max_intentos_login: number;
  bloqueo_minutos: number;
}

export const DEFAULT_ADMIN_SETTINGS: AdminSettings = {
  sesion_horas: 8,
  max_intentos_login: 5,
  bloqueo_minutos: 15,
};
