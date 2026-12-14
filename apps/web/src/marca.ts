// RN-08.12: el servidor inyecta la marca en `window.__MARCA__`; estos son los valores por defecto (demo, DEC-10).
interface MarcaWeb {
  empresa: string;
  agente: string;
  logo: string | null;
}

const POR_DEFECTO: MarcaWeb = { empresa: "Materiales Horizonte", agente: "Paula", logo: null };

const inyectada = (globalThis as { __MARCA__?: Partial<MarcaWeb> }).__MARCA__;

export const marcaWeb: MarcaWeb = { ...POR_DEFECTO, ...inyectada };
export const AGENTE = marcaWeb.agente;
