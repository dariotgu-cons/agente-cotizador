// Supabase Storage por su API REST, sin SDK. La llave service role solo vive en el servidor (regla dura 4).
const BUCKET = "productos"; // RN-01.12: bucket público

export interface ImagenStorage {
  /** Sube o reemplaza y devuelve la URL pública. */
  subir(nombre: string, datos: Buffer): Promise<string>;
  borrar(nombre: string): Promise<void>;
}

export function createSupabaseStorage(
  config: { url: string; serviceKey: string },
  fetchFn: (url: string, init?: RequestInit) => Promise<Response> = fetch,
): ImagenStorage {
  const base = `${config.url.replace(/\/+$/, "")}/storage/v1`;
  const auth = { authorization: `Bearer ${config.serviceKey}`, apikey: config.serviceKey };

  /** `null` si salió bien; si no, el estado y el mensaje de Storage (a veces responde 400 con el 404 en el cuerpo). */
  async function llamar(ruta: string, init: RequestInit & { headers?: Record<string, string> }) {
    const res = await fetchFn(`${base}/${ruta}`, { ...init, headers: { ...auth, ...init.headers } });
    if (res.ok) return null;
    const texto = await res.text().catch(() => "");
    const noExiste = res.status === 404 || /"statusCode":\s*"404"|not found/i.test(texto);
    return { noExiste, texto, error: new Error(`Storage respondió ${res.status}: ${texto.slice(0, 200)}`) };
  }

  return {
    async subir(nombre, datos) {
      const enviar = () =>
        llamar(`object/${BUCKET}/${nombre}`, {
          method: "POST",
          headers: { "content-type": "image/webp", "x-upsert": "true" },
          body: new Uint8Array(datos),
        });
      let fallo = await enviar();
      if (fallo && /bucket not found/i.test(fallo.texto)) {
        const creado = await llamar("bucket", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
        });
        if (creado) throw creado.error;
        fallo = await enviar();
      }
      if (fallo) throw fallo.error;
      return `${base}/object/public/${BUCKET}/${nombre}`;
    },
    async borrar(nombre) {
      const fallo = await llamar(`object/${BUCKET}/${nombre}`, { method: "DELETE" });
      if (fallo && !fallo.noExiste) throw fallo.error;
    },
  };
}
