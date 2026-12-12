// Caché mínima con TTL corto para lecturas remotas poco cambiantes (configuración, reglas de precio, imágenes).
// Nunca se usa para existencias (RN-06.4). Guarda la promesa en vuelo; los fallos no se cachean.
export function ttlCache<T>(ttlMs: number, load: () => Promise<T>, now: () => number = Date.now): () => Promise<T> {
  let hit: { at: number; p: Promise<T> } | null = null;
  return () => {
    if (hit && now() - hit.at < ttlMs) return hit.p;
    const p = load();
    const entry = { at: now(), p };
    hit = entry;
    p.catch(() => {
      if (hit === entry) hit = null;
    });
    return p;
  };
}
