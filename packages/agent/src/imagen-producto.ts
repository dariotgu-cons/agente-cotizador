// Imagen genérica por categoría cuando el producto no tiene la suya (RN-01.12). Los archivos viven en apps/web/public.
const GENERICAS: Record<string, string> = {
  "Cemento y concreto": "cemento",
  "Acero y varilla": "acero",
  "Bloques y agregados": "bloques",
  Pinturas: "pinturas",
  "Electricidad y plomería": "electricidad",
};

/** `null` si la categoría no tiene genérica: la página muestra el marcador con el nombre (RN-04.21). */
export function imagenProducto(imagenUrl: string | null, categoria: string): string | null {
  if (imagenUrl) return imagenUrl;
  const slug = GENERICAS[categoria];
  return slug ? `/img/categorias/${slug}.svg` : null;
}
