# SPEC-09 Importación de catálogo e integración

Estado: BORRADOR

## Objetivo
Que un cliente piloto real cargue su catálogo completo sin teclearlo producto por producto, mantenga existencias (y si quiere, precios) al día desde su sistema y se lleve las cotizaciones finalizadas a su ERP (DEC-55, amplía DEC-20).

## Reglas de negocio
**Importar catálogo desde el panel**
- **RN-09.1** Nueva pantalla del panel "Importar catálogo". Acepta un archivo CSV en UTF-8 con las columnas de `catalogo.csv` del paquete (SPEC-08 RN-08.3). Máximo 5 000 filas y 2 MB. Excel se guarda como CSV antes de subirlo (P-09.1).
- **RN-09.2** Subir el archivo no cambia nada: el servidor devuelve una vista previa con cuatro grupos: productos nuevos, productos con cambios (campo por campo, precio anterior y nuevo), filas sin cambios y filas con error (número de fila, campo y motivo). Con alguna fila con error, el botón "Aplicar" queda deshabilitado.
- **RN-09.3** "Aplicar" guarda todo en una sola transacción: crea los nuevos y actualiza los existentes por SKU. Si algo falla, no se guarda nada.
- **RN-09.4** Los productos que no vienen en el archivo no se borran. La opción "Desactivar los que no vienen en el archivo" (apagada por defecto) los marca `activo = false` y la vista previa los lista antes de aplicar.
- **RN-09.5** Cada cambio de existencia por importación crea un movimiento en `movimientos_inventario` con `origen = panel` y motivo "Importación de catálogo" (RN-06.9). Un cambio de precio afecta solo a líneas nuevas (RN-02.1).
- **RN-09.6** La vista previa se guarda 30 minutos con un id; "Aplicar" usa ese id y vuelve a validar. Si el catálogo cambió mientras tanto, pide repetir la vista previa.

**API de inventario**
- **RN-09.7** `POST /api/integracion/inventario` con encabezado `Authorization: Bearer <token>`. El token vive solo en el servidor como `INTEGRACION_TOKEN_HASH` (hash, igual que `ADMIN_PASSWORD_HASH`). Sin la variable, la ruta responde 404.
- **RN-09.8** Cuerpo validado con Zod:
```json
{ "referencia": "ERP-2026-12-13-0800",
  "items": [ { "sku": "CEM-001", "existencia": "120", "precio_base": "9.95" } ] }
```
  Máximo 1 000 items. `precio_base` solo se aplica si `integracion_actualiza_precios = true` en `configuracion` (por defecto `false`); si no, se ignora y la respuesta lo indica.
- **RN-09.9** Cada item se procesa por separado: los SKU desconocidos o con datos inválidos se rechazan sin detener los demás. Respuesta 200:
```json
{ "aplicados": 1, "sin_cambios": 0,
  "rechazados": [ { "sku": "XYZ-999", "motivo": "SKU no existe" } ],
  "precios_ignorados": false }
```
- **RN-09.10** Cada cambio de existencia crea un movimiento con `origen = integracion` y motivo `referencia`. Repetir la misma `referencia` en 24 horas devuelve la respuesta original sin aplicar de nuevo (idempotencia).
- **RN-09.11** Límite de 60 solicitudes por minuto por token; al excederlo responde 429.

**Exportar cotizaciones**
- **RN-09.12** El panel agrega "Exportar CSV" en la lista de cotizaciones, con los filtros activos: una fila por línea (folio, fecha, estado efectivo, cliente, empresa, correo, SKU, nombre, cantidad, unidad, precio unitario, descuento, neto de línea, subtotal, impuesto, total, moneda, sujeto a disponibilidad).
- **RN-09.13** `GET /api/integracion/cotizaciones?desde=AAAA-MM-DD` con el mismo token devuelve las cotizaciones finalizadas desde esa fecha, en JSON, con el mismo contenido que el CSV. Nunca devuelve transcripciones ni existencias.

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `INTEGRACION_TOKEN_HASH` | sin valor (API apagada) | variable de entorno |
| `integracion_actualiza_precios` | false | `configuracion` |
| Máximo de filas de importación | 5 000 | código |
| Máximo de items por solicitud | 1 000 | código |
| Límite de solicitudes | 60 por minuto | código |

## Casos borde
- CSV con columnas en otro orden → se aceptan por nombre de encabezado.
- CSV con BOM o separador `;` → el BOM se ignora; `;` se rechaza con el mensaje "Guarda el archivo como CSV separado por comas".
- SKU repetido dentro del mismo archivo → error en las dos filas.
- Existencia negativa por API → item rechazado.
- La integración baja la existencia de un producto que está en un borrador abierto → el borrador no cambia; la siguiente validación de existencia usa el valor nuevo (SPEC-06).

## Criterios de aceptación
- **CA-09.1** Dado un CSV con 3 productos nuevos, 2 cambios de precio y 1 fila con precio inválido, entonces la vista previa muestra los cuatro grupos y "Aplicar" está deshabilitado.
- **CA-09.2** Dado el mismo CSV corregido, cuando se aplica, entonces se crean 3, se actualizan 2 y las cotizaciones en borrador conservan sus precios.
- **CA-09.3** Dado un error de base a mitad de "Aplicar", entonces no queda ningún cambio guardado.
- **CA-09.4** Dada una solicitud sin token o con token incorrecto, entonces la API responde 401 y no cambia nada.
- **CA-09.5** Dados 2 items válidos y 1 SKU inexistente, entonces se aplican 2, se rechaza 1 y hay 2 movimientos con `origen = integracion`.
- **CA-09.6** Dada la misma `referencia` dos veces, entonces la segunda no crea movimientos y devuelve la misma respuesta.
- **CA-09.7** Dado `integracion_actualiza_precios = false` y un item con `precio_base`, entonces el precio no cambia y `precios_ignorados` es `true`.
- **CA-09.8** Dadas 2 cotizaciones finalizadas con 3 líneas en total, entonces el CSV exportado tiene 3 filas, con la moneda de cada cotización (SPEC-10 RN-10.4).

## Fuera de alcance
Conectores nativos con un ERP específico, sincronización programada desde Paula (el sistema del cliente es quien llama), importar imágenes en lote, Excel nativo (.xlsx), webhooks salientes.

## Preguntas abiertas
- P-09.1 ¿El piloto necesita subir .xlsx directamente? Requiere una dependencia nueva para leer Excel; se justifica en el PR si se aprueba.
