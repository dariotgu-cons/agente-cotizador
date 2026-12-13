// Conversión de la imagen subida a WebP de 800 px de lado mayor (RN-07.17).
import sharp from "sharp";

export const LADO_MAXIMO = 800;
const MAX_PIXELES = 50_000_000; // una imagen pequeña en bytes no debe agotar la memoria al descomprimirse

/** Solo JPG, PNG o WebP según su contenido: no se confía en el nombre ni en el Content-Type. */
function formatoAdmitido(b: Buffer): boolean {
  const png = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const webp = b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";
  return png || jpg || webp;
}

/** `null` si el archivo no es una imagen admitida o está dañado. */
export async function convertirAWebp(original: Buffer): Promise<Buffer | null> {
  if (!formatoAdmitido(original)) return null;
  try {
    return await sharp(original, { limitInputPixels: MAX_PIXELES, failOn: "error" })
      .rotate() // respeta la orientación de las fotos de celular
      .resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
}
