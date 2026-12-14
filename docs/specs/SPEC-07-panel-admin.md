# SPEC-07 Panel de administración

Estado: APROBADA (2026-12-10)

## Objetivo
Que el operador actualice precios, existencias y productos desde una página propia, y vea las cotizaciones que Paula genera. Cualquier cambio se refleja en la siguiente respuesta de Paula (RN-01.10).

## Reglas de negocio
**Acceso**
- **RN-07.1** El panel vive en `/admin` y pide una sola contraseña de operador (DEC-12), guardada como hash en la variable `ADMIN_PASSWORD_HASH`.
- **RN-07.2** Al entrar se crea una sesión con cookie `httpOnly`, `secure` y `sameSite=strict`, que vence a las `sesion_horas`. Hay un botón "Salir".
- **RN-07.3** Tras `max_intentos_login` fallidos desde la misma IP, el login se bloquea `bloqueo_minutos`.
- **RN-07.4** Toda ruta `/api/admin/*` responde 401 sin sesión válida.

**Productos**
- **RN-07.5** Lista de productos con búsqueda por SKU o nombre y filtros por categoría, estado de inventario y activo. Columnas: SKU, nombre, categoría, unidad, precio base, existencia, estado, activo.
- **RN-07.6** Alta de producto con los campos de SPEC-01 y SPEC-06. Validaciones: SKU con formato `CAT-NNN` y único, precio > 0, unidad de la lista permitida, `cantidad_minima` > 0, `multiplo` > 0, existencia ≥ 0, al menos un sinónimo recomendado (aviso, no bloqueo).
- **RN-07.7** Edición de producto: todos los campos menos el SKU. Cambiar el precio no altera líneas ya agregadas a cotizaciones (RN-02.1).
- **RN-07.8** Los productos no se borran: se desactivan (`activo = false`), para conservar el historial de cotizaciones.
- **RN-07.9** Tramos de volumen editables dentro del producto: agregar, cambiar y quitar tramos (`cantidad_min`, `porcentaje`, vigencia). No puede haber dos tramos con la misma `cantidad_min`; el porcentaje va de 0.01% a 50%.
- **RN-07.17** Imagen del producto: se sube desde el alta o la edición, en JPG, PNG o WebP de hasta `max_imagen_mb`. El servidor la convierte a WebP de 800 px de lado mayor y la guarda en Supabase Storage como `<SKU>.webp`. Se puede reemplazar o quitar.

**Inventario**
- **RN-07.10** Ajuste de existencia desde la lista o el producto, de dos formas: fijar un valor nuevo, o sumar o restar una cantidad. El motivo es obligatorio (RN-06.9).
- **RN-07.11** Cada producto muestra su historial de movimientos, del más reciente al más antiguo.

**Cotizaciones**
- **RN-07.12** Lista de cotizaciones finalizadas, de la más reciente a la más antigua: folio, fecha, cliente, empresa, total, estado y si tiene líneas sujetas a disponibilidad.
- **RN-07.13** Detalle de solo lectura con líneas, montos y la transcripción de la conversación, más un enlace a la página pública (SPEC-05).
- **RN-07.14** El operador puede marcar una cotización como `aceptada`. El estado `vencida` se asigna solo por fecha (RN-02.9), también a las ya `aceptada`, en el detalle, la lista y el filtro por estado (DEC-50). Una cotización `vencida` no se puede marcar como `aceptada`: la API responde 422 (DEC-48).

**General**
- **RN-07.15** Todo guardado muestra confirmación o el error de validación junto al campo. Sin recargar la página completa.
- **RN-07.16** El panel está en español, con la marca de `nombre_empresa`, y es responsivo: usable en celular desde 360 px (la tabla de productos pasa a tarjetas) y cómodo en computadora (DEC-22).

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `ADMIN_PASSWORD_HASH` | sin valor; se genera al instalar | variable de entorno |
| `sesion_horas` | 8 | tabla `configuracion` |
| `max_intentos_login` | 5 | tabla `configuracion` |
| `bloqueo_minutos` | 15 | tabla `configuracion` |
| `max_imagen_mb` | 2 | tabla `configuracion` |
| Unidades permitidas | unidad, saco, metro, m², m³, galón, caja | tabla `configuracion` |

## Pantallas
| Pantalla | Ruta | Acciones |
| --- | --- | --- |
| Entrar | `/admin/login` | Contraseña, entrar |
| Productos | `/admin` | Buscar, filtrar, nuevo, editar, ajustar existencia, activar o desactivar |
| Producto | `/admin/productos/:sku` | Editar datos, tramos de volumen, historial de inventario |
| Nuevo producto | `/admin/productos/nuevo` | Crear |
| Cotizaciones | `/admin/cotizaciones` | Filtrar por estado, abrir detalle |
| Detalle de cotización | `/admin/cotizaciones/:folio` | Ver líneas y transcripción, marcar aceptada, abrir página pública |

## Contrato de API del panel
Todas responden JSON y, salvo login, exigen sesión (RN-07.4). Errores de validación: 422 con `{ "errores": { "campo": "mensaje" } }`. La lista de productos, la lista de cotizaciones y el detalle de cotización incluyen además `nombre_empresa`, para mostrar la marca (RN-07.16, DEC-49).

| Método | Ruta | Uso |
| --- | --- | --- |
| POST | `/api/admin/login` | Entrar con contraseña |
| POST | `/api/admin/logout` | Salir |
| GET | `/api/admin/productos?q=&categoria=&estado=&activo=` | Lista con filtros |
| POST | `/api/admin/productos` | Alta de producto |
| GET | `/api/admin/productos/:sku` | Detalle con tramos e historial |
| PATCH | `/api/admin/productos/:sku` | Editar datos o activar/desactivar |
| PUT | `/api/admin/productos/:sku/imagen` | Subir o reemplazar imagen (multipart) |
| DELETE | `/api/admin/productos/:sku/imagen` | Quitar imagen |
| PUT | `/api/admin/productos/:sku/tramos` | Reemplazar la lista de tramos |
| POST | `/api/admin/productos/:sku/ajustes` | Ajuste de existencia `{ modo: "fijar" \| "sumar", cantidad, motivo }` |
| GET | `/api/admin/cotizaciones?estado=` | Lista de cotizaciones |
| GET | `/api/admin/cotizaciones/:folio` | Detalle con transcripción |
| PATCH | `/api/admin/cotizaciones/:folio` | Marcar `aceptada` |

## Guion de demo (debe funcionar de punta a punta)
1. El operador entra al panel y sube CEM-001 de 9.75 a 10.25.
2. En otra pestaña, el cliente pide a Paula 10 sacos de cemento y escucha el precio nuevo.
3. El operador ajusta BLO-001 a existencia 0 con motivo "Venta en tienda".
4. El cliente pide block; Paula dice que está agotado y ofrece alternativas.
5. El operador agrega un producto nuevo y Paula lo encuentra en la siguiente búsqueda.
6. La cotización aparece en la lista del panel con su folio.

## Criterios de aceptación
- **CA-07.1** Dada una contraseña incorrecta 5 veces desde la misma IP, entonces el sexto intento se rechaza aunque sea correcto, hasta pasados 15 minutos.
- **CA-07.2** Dada una llamada a `/api/admin/productos` sin cookie de sesión, entonces responde 401.
- **CA-07.3** Dado un SKU repetido o con formato inválido al crear, entonces se rechaza con mensaje junto al campo.
- **CA-07.4** Dado un cambio de precio guardado, cuando Paula busca el producto, entonces usa el precio nuevo, sin reiniciar el servidor.
- **CA-07.5** Dada una cotización en borrador con CEM-001 a 9.75, cuando el precio cambia a 10.25, entonces esa línea conserva 9.75.
- **CA-07.6** Dado un producto desactivado, entonces no aparece para Paula pero sigue visible en el panel y en cotizaciones anteriores.
- **CA-07.7** Dados dos tramos con la misma `cantidad_min`, entonces el guardado se rechaza.
- **CA-07.8** Dado un ajuste sin motivo, entonces se rechaza.
- **CA-07.9** Dada una cotización finalizada por Paula, entonces aparece en la lista con folio, cliente y total iguales a la página pública.
- **CA-07.11** Dada una imagen PNG de 1.5 MB subida a un producto, entonces queda guardada como WebP de máximo 800 px y se ve en el panel y en la página de Paula; una de 3 MB se rechaza.
- **CA-07.12** Dado un celular de 360 px de ancho, entonces se pueden buscar productos, ajustar existencia y cambiar un precio sin desplazamiento horizontal.
- **CA-07.10** Dado el guion de demo, entonces los 6 pasos se completan sin errores.

## Fuera de alcance
Varios usuarios o roles, recuperar contraseña, importar o exportar CSV, editar la configuración general desde el panel (se hace en Supabase), varias imágenes por producto, reportes y gráficas.

Futuro (no en la demo): conectar el inventario de bodega o tienda para que las existencias se actualicen solas. El diseño ya lo permite: los ajustes guardan `origen` (SPEC-06) y bastará un endpoint `POST /api/integracion/inventario` protegido con llave de API, o una sincronización programada, que registre movimientos con `origen = integracion` (DEC-20).

## Preguntas abiertas
Ninguna.
