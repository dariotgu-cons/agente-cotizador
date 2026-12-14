# SPEC-05 Página pública de la cotización

Estado: BORRADOR

## Objetivo
Que el cliente abra, comparta, imprima o descargue en PDF la cotización que armó con Paula, desde el celular, con un enlace que solo conoce quien lo recibió.

## Reglas de negocio
**Acceso**
- **RN-05.1** La página vive en `/c/:token` (RN-04.6). No pide inicio de sesión; el token de 22 caracteres aleatorios es la protección.
- **RN-05.2** Solo existen páginas de cotizaciones finalizadas. Un token inválido muestra "No encontramos esta cotización" con código 404, sin revelar si el folio existe.
- **RN-05.3** La página lleva `noindex` para que no aparezca en buscadores.

**Contenido**
- **RN-05.4** Encabezado: logo y `nombre_empresa`, folio, fecha de emisión, vigente hasta y estado (`enviada`, `aceptada`, `vencida`).
- **RN-05.5** Cliente: nombre, empresa si existe y correo enmascarado (ej. `d***@gmail.com`).
- **RN-05.6** Cada línea: imagen miniatura, SKU, nombre, cantidad y unidad, precio unitario, descuento por volumen (% y monto), total de línea, y leyenda "Sujeto a disponibilidad" si aplica (RN-06.10).
- **RN-05.7** Totales: subtotal neto, impuesto con su nombre y porcentaje (IVA 13% en construcción) y total, en la moneda de la cotización con 2 decimales (SPEC-10 RN-10.4, RN-10.6, RN-10.9).
- **RN-05.8** Notas fijas al pie: "Precios en dólares (USD). Cotización válida hasta AAAA-MM-DD." (la moneda es la de la cotización, SPEC-10 RN-10.10) y, si hay líneas marcadas, "Las cantidades sujetas a disponibilidad las confirma un asesor antes de facturar."
- **RN-05.9** Bloque de contacto con teléfono y correo de la empresa (`contacto_telefono`, `contacto_correo`), con enlaces `tel:` y `mailto:`.
- **RN-05.10** Nunca muestra existencias (RN-06.12) ni datos internos (IDs, transcripción).

**Vigencia**
- **RN-05.11** Pasada la fecha `vigente_hasta`, el estado se muestra `vencida`, aunque la cotización estuviera `aceptada` (DEC-50), con el aviso "Esta cotización venció el AAAA-MM-DD; los precios pueden haber cambiado". Sigue visible y descargable.

**Acciones**
- **RN-05.12** Botón "Descargar PDF": PDF generado en el servidor con el mismo contenido, tamaño carta, nombre de archivo `<folio>.pdf`. Sin navegador headless, para no exceder la memoria del hosting.
- **RN-05.13** Botón "Compartir": en celular abre el menú nativo de compartir (Web Share API); si no existe, copia el enlace y muestra "Enlace copiado".
- **RN-05.14** Botón "Imprimir": usa la impresión del navegador con una hoja de estilos de impresión limpia (sin botones).

**Diseño (mobile-first, DEC-22)**
- **RN-05.15** En celular (desde 360 px) las líneas se muestran como tarjetas apiladas y los botones fijos abajo; en computadora, como tabla.
- **RN-05.16** La página carga en menos de 2 s en una conexión 4G (imágenes WebP de SPEC-07 en tamaño miniatura).

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `contacto_telefono` | +503 2200-0000 (ficticio) | tabla `configuracion` |
| `contacto_correo` | ventas.materialeshorizonte@yopmail.com (ficticio, DEC-30) | tabla `configuracion` |
| Tamaño del PDF | Carta (8.5 × 11 in) | código |

## Criterios de aceptación
- **CA-05.1** Dada una cotización finalizada con los datos del Ejemplo A (SPEC-02), entonces la página y el PDF muestran total 430.02, IVA 49.47 y los mismos montos por línea.
- **CA-05.2** Dado un token inventado, entonces responde 404 con el mensaje de RN-05.2.
- **CA-05.3** Dada una cotización con `vigente_hasta` de ayer, entonces muestra `vencida` y el aviso, y el PDF también.
- **CA-05.4** Dada una línea sujeta a disponibilidad, entonces la leyenda aparece en la línea y la nota en el pie, en página y PDF.
- **CA-05.5** Dado un celular de 360 px, entonces no hay desplazamiento horizontal y los 3 botones son visibles.
- **CA-05.6** Dado "Descargar PDF", entonces se descarga `COT-2026-NNNN.pdf` en menos de 3 s.
- **CA-05.7** Dado "Compartir" en un navegador sin Web Share API, entonces el enlace queda copiado.
- **CA-05.8** Dado el HTML de la página, entonces contiene `noindex` y no contiene existencias, IDs internos ni el correo completo.
- **CA-05.9** Dado que el operador marca la cotización como `aceptada` en el panel, entonces la página muestra ese estado al recargar (mientras no haya pasado `vigente_hasta`, DEC-50).

## Fuera de alcance
Aceptar o firmar la cotización en línea, pagar, editarla, varios idiomas. Envío de correos (cotización al cliente, aviso de escalamiento al asesor): segunda fase (DEC-30).

## Preguntas abiertas
Ninguna. P-05.1 resuelta por DEC-30.
