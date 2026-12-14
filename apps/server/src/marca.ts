// RN-08.12: marca de la instancia (empresa, agente, color, logo) desde `configuracion`.
export interface Marca {
  nombre_empresa: string;
  agente_nombre: string;
  /** #RRGGBB o null si la instancia no define color (se conserva el de la hoja de estilos). */
  color_primario: string | null;
  logo_url: string | null;
}

/** Valores por defecto de la demo (DEC-10); solo se usan si `configuracion` no los trae. */
export const MARCA_POR_DEFECTO: Marca = {
  nombre_empresa: "Materiales Horizonte",
  agente_nombre: "Paula",
  color_primario: null,
  logo_url: null,
};

const COLOR = /^#[0-9a-fA-F]{6}$/;

export function marcaDeConfig(cfg: Record<string, string | undefined>): Marca {
  const color = cfg.color_primario?.trim();
  return {
    nombre_empresa: cfg.nombre_empresa?.trim() || MARCA_POR_DEFECTO.nombre_empresa,
    agente_nombre: cfg.agente_nombre?.trim() || MARCA_POR_DEFECTO.agente_nombre,
    color_primario: color && COLOR.test(color) ? color : null,
    logo_url: cfg.logo_url?.trim() || null,
  };
}

export const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Sustituye `{{empresa}}`, `{{agente}}` y `<!--marca-->` (color y datos para el script de la web). */
export function inyectarMarca(html: string, m: Marca): string {
  const estilo = m.color_primario ? `<style>:root{--brand:${m.color_primario}}</style>` : "";
  const datos = JSON.stringify({ empresa: m.nombre_empresa, agente: m.agente_nombre, logo: m.logo_url }).replace(/</g, "\\u003c");
  return html
    .replace("<!--marca-->", () => `${estilo}<script>window.__MARCA__=${datos}</script>`)
    .replace(/\{\{empresa\}\}/g, () => esc(m.nombre_empresa))
    .replace(/\{\{agente\}\}/g, () => esc(m.agente_nombre));
}
