# SPEC-06 Inventario

Estado: APROBADA (2026-12-10)

## Objetivo
Que Paula sepa si hay suficiente de cada producto al cotizar, sin revelar cantidades exactas. El operador ajusta existencias desde el panel (SPEC-07) y el vendedor confirma la cantidad final al facturar.

## Reglas de negocio
- **RN-06.1** Cada producto tiene `existencia` ≥ 0, en su unidad de venta (SPEC-01, RN-01.4). Hay una sola bodega.
- **RN-06.2** Estado de inventario, calculado y nunca guardado: `agotado` si existencia = 0; `bajo` si 0 < existencia ≤ `existencia_minima`; `disponible` en otro caso.
- **RN-06.3** Cotizar no descuenta ni reserva inventario. La existencia solo cambia por ajustes del operador.
- **RN-06.4** La existencia se lee sin caché cada vez que se busca o se agrega un producto.
- **RN-06.5** Si la cantidad pedida es menor o igual a la existencia, la línea se agrega normal.
- **RN-06.6** Si la cantidad pedida supera la existencia, Paula dice que en este momento hay menos unidades de las que necesita, sin decir cuántas, y ofrece cotizar la cantidad completa sujeta a confirmación del vendedor. Si el cliente acepta, la línea se marca `sujeto_disponibilidad = true` (DEC-16).
- **RN-06.7** Si el producto está agotado, Paula lo dice y primero ofrece hasta 2 alternativas disponibles de la misma categoría. Si el cliente insiste, se cotiza con `sujeto_disponibilidad = true`.
- **RN-06.8** Paula nunca dice el número de existencias. Cuando el cliente pide una cantidad, solo confirma "sí tenemos esa cantidad" o "tenemos menos unidades" (DEC-17).
- **RN-06.9** Cada ajuste del operador queda registrado en `movimientos_inventario` con fecha, producto, existencia anterior, existencia nueva y motivo. Un ajuste no puede dejar la existencia en negativo.
- **RN-06.10** Las líneas `sujeto_disponibilidad` se muestran con la leyenda "Sujeto a disponibilidad" en el panel de Paula y en la página de la cotización (SPEC-05).
- **RN-06.11** Escasez: si el cliente solo pregunta precio, sin pedir cotización, y el producto está en estado `bajo`, Paula puede decir "quedan pocas unidades" para impulsar la cotización. Solo cuando el estado real es `bajo`; nunca en `disponible`.
- **RN-06.12** Para que Paula no pueda revelar números, las tools no le entregan la existencia: solo el estado y si alcanza o no.

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `existencia_minima` | 10 | campo por producto en `productos` |
| `max_alternativas_agotado` | 2 | tabla `configuracion` |
| Existencias semilla | 25 disponibles, 3 en estado bajo, 2 agotados | `catalogo.csv` |

## Cambios de datos
- `productos`: agregar `existencia numeric(12,2) not null default 0` y `existencia_minima numeric(12,2) not null default 10`.
- `cotizacion_items`: agregar `sujeto_disponibilidad boolean not null default false`.
- Tabla nueva `movimientos_inventario`: `id`, `producto_id`, `existencia_anterior`, `existencia_nueva`, `motivo` (texto obligatorio), `origen` (`panel` en la demo; reservado `integracion` para el futuro, DEC-20), `creado_en`.

## Contratos de tools (cambios)
- `buscar_productos`: cada resultado suma `estado_inventario` (`disponible`, `bajo`, `agotado`), nunca la existencia.
- `agregar_item` y `actualizar_item`: entrada suma `aceptar_sujeto_disponibilidad: boolean?` (por defecto false). Si la cantidad supera la existencia y no viene en true, no agregan la línea y devuelven:
```json
{ "agregado": false, "motivo": "excede_existencia", "estado_inventario": "bajo", "alternativas": [] }
```
`alternativas` solo se llena si el producto está agotado (RN-06.7).

## Flujo principal
1. Cliente: "quiero 50 sacos de cemento". Existencia: 35.
2. `agregar_item` responde `excede_existencia`.
3. Paula: "En este momento tenemos menos unidades de las que necesitas. ¿Te cotizo los 50 sacos y un asesor te confirma la cantidad disponible?"
4. Si acepta, llama `agregar_item` con 50 y `aceptar_sujeto_disponibilidad = true`. Si prefiere otra cantidad, la agrega con esa cantidad y se valida de nuevo.

Flujo de escasez: cliente pregunta "¿a cuánto está el block?" sin pedir cotización; estado `bajo` → Paula: "Está a 0.85 más IVA; quedan pocas unidades. ¿Te preparo una cotización?"

## Casos borde
- El operador baja la existencia mientras hay un borrador abierto → las líneas ya agregadas no cambian; la validación aplica a las nuevas y a los cambios de cantidad.
- Existencia con decimales en productos por metro (cable) → se compara con decimales.
- Ajuste que dejaría existencia negativa → el panel lo rechaza con mensaje.

## Criterios de aceptación
- **CA-06.1** Dado un producto con existencia 0, entonces `buscar_productos` lo devuelve con estado `agotado`.
- **CA-06.2** Dado `existencia_minima` 10 y existencia 8, entonces el estado es `bajo`; con 11, `disponible`.
- **CA-06.3** Dada existencia 35 y pedido de 50 sin aceptación, entonces no se agrega la línea y la respuesta trae `excede_existencia` sin ningún número de existencia.
- **CA-06.4** Dado el mismo pedido con `aceptar_sujeto_disponibilidad = true`, entonces se agrega la línea de 50 con la marca, y los montos se calculan igual que cualquier línea (SPEC-02).
- **CA-06.5** Dado un producto agotado, entonces la respuesta trae como máximo 2 alternativas disponibles de la misma categoría.
- **CA-06.6** Dada una cotización finalizada, entonces la existencia de sus productos no cambió.
- **CA-06.7** Dado un ajuste de 35 a 60 con motivo "Compra a proveedor", entonces existe un registro en `movimientos_inventario` con 35, 60 y el motivo, y el panel muestra 60; un pedido de 50 ya no devuelve `excede_existencia`.
- **CA-06.8** Dada cualquier conversación de prueba, entonces Paula nunca menciona un número de existencias, y ninguna respuesta de tool contiene el campo `existencia`.
- **CA-06.9** Dado un ajuste que dejaría -5, entonces se rechaza y la existencia no cambia.
- **CA-06.10** Dado un producto `bajo` y una pregunta solo de precio, entonces Paula puede usar "quedan pocas unidades"; dado un producto `disponible`, nunca la usa.

## Fuera de alcance
Reservas, descuento automático al vender, varias bodegas, compras a proveedores, alertas por correo de existencia baja.

## Preguntas abiertas
Ninguna. P-06.1 resuelta por DEC-16 y P-06.2 por DEC-17.
