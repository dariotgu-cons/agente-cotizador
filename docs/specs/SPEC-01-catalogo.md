# SPEC-01 Catálogo de productos

Estado: APROBADA (2026-12-10)

## Objetivo
Definir los productos que Paula puede cotizar y cómo los encuentra cuando el cliente los nombra por voz.

## Reglas de negocio
- **RN-01.1** Cada producto tiene un SKU único. En construcción el formato es `CAT-NNN` (ej. `CEM-001`); cada paquete de industria define el suyo en `formato_sku` (SPEC-08 RN-08.3).
- **RN-01.2** Paula solo ve productos con `activo = true`.
- **RN-01.3** `precio_base` está en la moneda de la instancia (USD en construcción, SPEC-10 RN-10.1), sin IVA, con 2 decimales y es mayor que 0.
- **RN-01.4** Cada producto tiene una unidad de venta obligatoria, de la lista `unidades` del paquete (en construcción: unidad, saco, metro, m², m³, galón, caja).
- **RN-01.5** Cada producto define `cantidad_minima` (por defecto 1) y `multiplo` (por defecto 1). Si `permite_decimal = false`, la cantidad debe ser entera.
- **RN-01.6** Cada producto tiene `sinonimos`: las formas en que la gente lo dice en voz (ej. "block" para "Bloque de concreto 15 cm"). Incluyen el vocabulario regional del país donde se implemente (ej. "grava", "piedrín", "ripio" para "Piedra triturada 3/4", o "fierro" para varilla), validado con el operador (RN-03.25); se editan en el panel (DEC-35).
- **RN-01.7** La búsqueda compara la consulta contra nombre, sinónimos y categoría, sin distinguir mayúsculas ni acentos, y devuelve como máximo `max_resultados_busqueda` productos ordenados por relevancia. Ignora palabras vacías (para, de, la, necesito, quiero…) y, si el hallazgo es por un sinónimo que el nombre oficial no contiene, devuelve `coincidio_sinonimo`: Paula usa el término del cliente, aclara el nombre oficial una sola vez y no inventa equivalencias (DEC-35).
- **RN-01.8** Si no hay coincidencias, la búsqueda devuelve una lista vacía y las categorías disponibles. Paula nunca menciona un producto que la búsqueda no devolvió.
- **RN-01.9** Si hay varias coincidencias de un mismo producto base (ej. varilla 3/8 y 1/2), Paula pregunta cuál antes de agregarlo.
- **RN-01.10** El catálogo se edita en el panel de administración (SPEC-07); los cambios se ven en la siguiente búsqueda, sin caché.
- **RN-01.11** Las existencias y cómo afectan la cotización se definen en SPEC-06 (inventario).
- **RN-01.12** Cada producto tiene una imagen principal (`imagen_url`), guardada en el bucket público `productos` de Supabase Storage. Sin imagen, se muestra una imagen genérica de su categoría; si tampoco la hay o no carga, un marcador con el nombre (SPEC-04 RN-04.21). La imagen no se envía al modelo: el servidor la manda al navegador cuando el producto se menciona o se agrega (DEC-21).

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `max_resultados_busqueda` | 5 | tabla `configuracion` |
| `moneda` | USD | tabla `configuracion` |
| Tamaño del catálogo semilla | 30 productos en 5 categorías: Cemento y concreto, Acero y varilla, Bloques y agregados, Pinturas, Electricidad y plomería | `packages/db/seed/catalogo.csv` |

## Datos de cada producto
| Campo | Tipo | Obligatorio | Ejemplo |
| --- | --- | --- | --- |
| `sku` | texto único | sí | CEM-001 |
| `nombre` | texto | sí | Cemento gris 42.5 kg |
| `descripcion` | texto | no | Uso general, saco de 42.5 kg |
| `categoria` | texto | sí | Cemento y concreto |
| `unidad` | texto | sí | saco |
| `precio_base` | numeric(12,2) | sí | 9.75 |
| `cantidad_minima` | numeric | sí (1) | 1 |
| `multiplo` | numeric | sí (1) | 1 |
| `permite_decimal` | booleano | sí (false) | false |
| `sinonimos` | lista de texto | no | cemento, bolsa de cemento |
| `activo` | booleano | sí (true) | true |
| `imagen_url` | texto | no | .../productos/CEM-001.webp |

## Contrato de la tool `buscar_productos`
Entrada: `{ "consulta": "string", "categoria": "string?" }`
Salida:
```json
{ "resultados": [ { "sku": "CEM-001", "nombre": "Cemento gris 42.5 kg", "unidad": "saco", "precio_base": 9.75, "cantidad_minima": 1, "multiplo": 1 } ],
  "categorias_disponibles": [] }
```
`categorias_disponibles` solo se llena cuando `resultados` está vacío.

## Flujo principal
1. El cliente nombra un producto ("necesito cemento").
2. Paula llama `buscar_productos` con la consulta.
3. Una coincidencia: la toma sin pedir confirmación y la nombra con su unidad; si ya hay cantidad, la agrega (SPEC-04 RN-04.2). Varias: pregunta cuál (RN-01.9). Ninguna: lo dice y ofrece categorías (RN-01.8).

## Casos borde
- Nombre coloquial o con error de transcripción ("sementó") → se resuelve por sinónimos o similitud; si no, RN-01.8.
- Producto inactivo nombrado por el cliente → se trata como inexistente.
- Cantidad por debajo del mínimo o fuera de múltiplo → lo valida SPEC-04 al agregar.

## Criterios de aceptación
- **CA-01.1** Dado el catálogo semilla, cuando se busca "cemento", entonces el primer resultado es `CEM-001`.
- **CA-01.2** Dado un producto con sinónimo "block", cuando se busca "block", entonces aparece en los resultados.
- **CA-01.3** Dadas las búsquedas "CEMENTO", "cemento" y "cémento", entonces los tres resultados son iguales.
- **CA-01.4** Dado un producto con `activo = false`, cuando se busca por su nombre exacto, entonces no aparece.
- **CA-01.5** Dada una búsqueda sin coincidencias, entonces `resultados` está vacío y `categorias_disponibles` trae las 5 categorías.
- **CA-01.6** Dada una búsqueda con más de 5 coincidencias, entonces se devuelven exactamente 5.
- **CA-01.7** Dado un cambio de precio en el panel, cuando se busca el producto de nuevo, entonces se ve el precio nuevo.
- **CA-01.8** Dado el seed, entonces existen 30 productos activos en 5 categorías, ningún SKU repetido y cada uno con imagen.
- **CA-01.9** Dado un producto sin imagen, entonces se muestra la imagen genérica de su categoría.

## Ampliaciones
Ficha técnica (`atributos`), códigos alternos, compatibilidad vehicular y plazo de entrega se definen en SPEC-08 (RN-08.14 a RN-08.22).

## Fuera de alcance
Varias imágenes por producto, galerías, variantes con atributos combinables, precios por cliente.

## Preguntas abiertas
Ninguna. P-01.1 resuelta por DEC-09 (materiales de construcción).
