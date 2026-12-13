// Miniatura de producto para el PDF (RN-05.6, RN-05.12). pdfkit solo lee PNG y JPEG, así que la WebP
// subida por el panel y la SVG genérica se convierten aquí. Ante cualquier fallo devuelve null: el PDF
// sale igual, con "Sin imagen".
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

/** Las genéricas por categoría viven en apps/web/public (ver `imagenProducto`). */
const PUBLICO = resolve(fileURLToPath(new URL("../../../web/public", import.meta.url)));
/** Deja margen para cumplir los 3 s de CA-05.6 aunque el almacenamiento no responda. */
const ESPERA_MS = 1500;
const BYTES_MAXIMOS = 5 * 1024 * 1024;
const LADO_PX = 120;

async function leer(url: string, pedir: typeof fetch): Promise<Buffer | null> {
  if (url.startsWith("/")) {
    const ruta = resolve(PUBLICO, `.${url}`);
    return ruta.startsWith(PUBLICO + sep) ? readFile(ruta) : null;
  }
  if (!/^https?:\/\//i.test(url)) return null;
  const res = await pedir(url, { signal: AbortSignal.timeout(ESPERA_MS) });
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > BYTES_MAXIMOS) return null;
  const datos = Buffer.from(await res.arrayBuffer());
  return datos.length > BYTES_MAXIMOS ? null : datos;
}

export async function cargarMiniatura(url: string, pedir: typeof fetch = fetch): Promise<Buffer | null> {
  try {
    let datos = await leer(url, pedir);
    if (!datos) return null;
    // El rótulo de las genéricas no se lee en miniatura y el contenedor no tiene fuentes del sistema.
    if (url.endsWith(".svg")) datos = Buffer.from(datos.toString("utf8").replace(/<text[\s\S]*?<\/text>/g, ""));
    return await sharp(datos)
      .resize(LADO_PX, LADO_PX, { fit: "contain", background: "#ffffff" })
      .flatten({ background: "#ffffff" })
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}
