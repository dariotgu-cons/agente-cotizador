// Cliente de /api/admin. La sesión viaja en una cookie httpOnly que el navegador maneja solo (RN-07.2).

export type Respuesta<T = unknown> =
  | { ok: true; datos: T }
  | { ok: false; status: number; errores: Record<string, string> };

export type Api = <T = unknown>(metodo: string, ruta: string, cuerpo?: unknown) => Promise<Respuesta<T>>;

const GENERAL = "No se pudo completar la acción. Inténtalo de nuevo.";

export function crearApi(fetchFn: (url: string, init?: RequestInit) => Promise<Response>, alSinSesion: () => void): Api {
  return async <T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<Respuesta<T>> => {
    const init: RequestInit = { method: metodo };
    if (cuerpo instanceof FormData) init.body = cuerpo;
    else if (cuerpo !== undefined) {
      init.body = JSON.stringify(cuerpo);
      init.headers = { "content-type": "application/json" };
    }
    let res: Response;
    try {
      res = await fetchFn(`/api/admin${ruta}`, init);
    } catch {
      return { ok: false, status: 0, errores: { general: "Sin conexión con el servidor." } };
    }
    const json = (await res.json().catch(() => null)) as { errores?: Record<string, string>; mensaje?: string } | null;
    if (res.ok && json) return { ok: true, datos: json as T };
    if (res.status === 401 && ruta !== "/login") alSinSesion();
    return { ok: false, status: res.status, errores: json?.errores ?? { general: json?.mensaje ?? GENERAL } };
  };
}
