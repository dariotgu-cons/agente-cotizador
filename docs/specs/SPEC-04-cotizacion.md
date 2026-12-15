# SPEC-04 Armado de la cotización y panel en vivo

Estado: APROBADA (2026-12-11), actualizada 2026-12-13 (DEC-37, DEC-39, DEC-41, DEC-42, DEC-44, DEC-46)

## Objetivo
Definir las tools con las que Paula arma la cotización, sus validaciones, y lo que el cliente ve en pantalla mientras habla: productos con imagen, líneas y totales en vivo.

## Reglas de negocio
**Cotización**
- **RN-04.1** Hay como máximo un borrador por conversación. Nace con el primer producto válido (RN-02.10).
- **RN-04.2** Cuando el producto está definido y hay cantidad, dicha en la misma frase o en varias, Paula llama `agregar_item` sin pedir confirmación ni repetir la cantidad para verificarla, y reconoce el cambio en una sola frase, sin repetir las líneas ya agregadas. La lista se lee solo en la revisión final (RN-04.18) o si el cliente la pide (DEC-44, DEC-46).
- **RN-04.3** Después de cada cambio, Paula dice lo que cambió y el total con IVA incluido (RN-02.6), en la misma frase del reconocimiento (RN-04.2). No dice precios unitarios ni montos por producto salvo que el cliente los pida (DEC-46).
- **RN-04.4** Si el cliente pide un producto que ya está en la cotización, Paula pregunta si suma a la cantidad o la reemplaza. Nunca hay dos líneas con el mismo SKU.
- **RN-04.5** Máximo `max_lineas` líneas por cotización. Al llegar al límite, Paula propone finalizar y abrir otra cotización después.
- **RN-04.6** `finalizar_cotizacion` exige al menos una línea y el nombre del cliente. Asigna folio `COT-AAAA-NNNN` (consecutivo por año), `token_publico` aleatorio de 22 caracteres, estado `enviada` y `vigente_hasta = hoy + vigencia_dias`.
- **RN-04.7** Al finalizar, Paula solo dice que el enlace de la cotización está en pantalla y se despide, sin leer folio, total ni líneas. La página muestra el botón "Ver mi cotización" (SPEC-05) (DEC-46).
- **RN-04.8** Un borrador sin finalizar al cerrar la sesión queda en estado `borrador` y no aparece en la lista del panel (RN-07.12).
- **RN-04.16** Paula pregunta la cantidad solo cuando el producto está definido: el cliente nombró algo que coincide con un único producto, o eligió uno de los sugeridos. Si la petición es genérica ("cemento", "pintura") y hay varias coincidencias, Paula menciona hasta 3 opciones y pregunta cuál necesita, sin preguntar cantidad. La pregunta de cantidad usa la unidad del producto (sacos, metros, galones) (DEC-27, RN-01.9).
- **RN-04.17** Si el cliente ya dio producto exacto y cantidad ("20 sacos de cemento gris"), en la misma frase o en varias, Paula lo agrega directo, sin preguntar cuál ni cuántos (RN-04.2).
- **RN-04.22** Con `estilo_venta = consultiva` (RN-08.23): si el cliente no sabe qué necesita, Paula pregunta por su necesidad antes de ofrecer productos, y no abre la conversación preguntando qué quiere cotizar. Si el cliente quiere comparar o pregunta por opciones, Paula las compara sin llamar `agregar_item` y agrega solo cuando el cliente elige. Si el cliente pide de forma clara un producto exacto con cantidad, aplica RN-04.2 (DEC-63).

- **RN-04.18** Antes de `finalizar_cotizacion`, Paula hace una única revisión final: todas las líneas (producto y cantidad, sin montos por producto) y el total con IVA incluido, y pregunta "¿la confirmamos?". La pantalla muestra el resumen, con montos, y el botón "Confirmar cotización" (DEC-37, DEC-46).
- **RN-04.18a** La cotización solo se finaliza con un "sí" del cliente o con el botón "Confirmar cotización". Si el cliente dice "no" o "cambiar", vuelve a la edición y no se finaliza. Tras un cambio posterior a la revisión, Paula dice solo lo que cambió y el total, vuelve a preguntar "¿la confirmamos?" y no relee las demás líneas (DEC-46).

**Validaciones de `agregar_item` y `actualizar_item`** (el servidor responde un código; Paula lo explica en una frase)
| Código | Cuándo | Qué dice Paula |
| --- | --- | --- |
| `producto_no_encontrado` | SKU inexistente o inactivo | Que no lo maneja y ofrece buscar otro |
| `cantidad_minima` | cantidad < `cantidad_minima` | La cantidad mínima de venta |
| `multiplo_invalido` | cantidad no es múltiplo de `multiplo` | Que se vende en múltiplos de N y propone el más cercano |
| `cantidad_no_entera` | decimal en producto sin `permite_decimal` | Que se vende por unidad completa |
| `excede_existencia` | ver SPEC-06 | Ver RN-06.6 y RN-06.7 |
| `limite_lineas` | ya hay `max_lineas` | Ver RN-04.5 |

**Panel en vivo (mobile-first, DEC-22)**
- **RN-04.9** La cotización es el contenido principal de la página: una sola columna (centrada en computadora), con las líneas siempre desplegadas. La conversación no se muestra (SPEC-03 RN-03.24, DEC-41).
- **RN-04.10** Cada línea muestra: imagen miniatura (RN-01.12), nombre, cantidad y unidad, precio unitario, total de línea, etiqueta "-N% por volumen" si aplica y etiqueta "Sujeto a disponibilidad" si aplica.
- **RN-04.11** Subtotal e IVA van al pie de las líneas. El total está siempre visible en la barra inferior, junto a los botones, aunque se desplacen las líneas.
- **RN-04.12** Cuando `buscar_productos` devuelve resultados, el área de imagen (RN-04.20) muestra hasta 3 tarjetas con imagen, nombre y precio unitario "+ IVA", para que el cliente vea lo que Paula menciona. Nunca muestran existencias (RN-06.12).
- **RN-04.13** Al agregar o cambiar una línea, esa línea se resalta 2 s.
- **RN-04.14** El panel es de solo lectura; todos los cambios se hacen hablando con Paula (DEC-28).
- **RN-04.15** Los eventos al navegador salen del servidor, nunca del modelo: `productos_sugeridos`, `cotizacion_actualizada`, `pedir_correo`, `correo_guardado` (DEC-64), `cotizacion_finalizada`.

**Área de imagen de materiales (DEC-42)**
- **RN-04.20** La página reserva siempre un área de imagen de materiales, entre la cabecera y la cotización. Está a la vista antes de cotizar, con sugerencias y con líneas; no se desplaza con ellas y su alto depende solo de la pantalla, no del contenido, para que nada salte. Con el teclado abierto se compacta, sin desaparecer.
- **RN-04.21** El área muestra lo más reciente entre las sugerencias (RN-04.12) y el último material agregado o cambiado (RN-04.13); en reposo, un marcador genérico. Un material sin `imagen_url`, o cuya imagen no carga, se muestra con un marcador "Sin imagen" y su nombre, también en la miniatura de su línea (RN-04.10). Nunca muestra existencias (RN-06.12).

**Accesibilidad en obra (DEC-39)**
- **RN-04.19** Los botones de acción miden al menos 48 px de alto. Todos los textos y botones tienen contraste mínimo 4.5:1 (WCAG AA), para leer con sol directo en el celular.

## Contratos de tools
| Tool | Entrada | Salida principal |
| --- | --- | --- |
| `buscar_productos` | `consulta`, `categoria?` | SPEC-01 + `estado_inventario` (SPEC-06) |
| `agregar_item` | `sku`, `cantidad`, `modo?` (`sumar` \| `reemplazar`), `aceptar_sujeto_disponibilidad?` | `agregado`, `motivo?`, `linea`, `totales` |
| `actualizar_item` | `sku`, `cantidad` (0 = quitar), `aceptar_sujeto_disponibilidad?` | `actualizado`, `motivo?`, `totales` |
| `ver_cotizacion` | — | `lineas`, `totales` |
| `registrar_cliente` | `nombre`, `empresa?` | `cliente_id` |
| `pedir_correo` | `motivo` (`cotizacion` \| `escalamiento`), `correo?` (el dictado) | Con `correo` válido lo guarda y lo muestra en pantalla; sin él o si es inválido abre el campo (RN-03.15); devuelve `correo` o `omitido` |
| `finalizar_cotizacion` | — | `folio`, `total`, `url` |
| `escalar_a_humano` | `motivo` | `escalada: true` |

`totales` = `{ subtotal_neto, iva, total }` calculados por SPEC-02. Las tools validan entradas con Zod y nunca aceptan precios del modelo.

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `max_lineas` | 20 | tabla `configuracion` |
| `max_tarjetas_sugeridas` | 3 | tabla `configuracion` |
| `vigencia_dias` | 15 (SPEC-02) | tabla `configuracion` |

## Flujo principal
1. Cliente: "Necesito cemento y varilla". Paula busca cemento; aparecen tarjetas.
2. Hay varias coincidencias. Paula: "Tengo cemento gris de 42.5 kg y cemento blanco de 25 kg. ¿Cuál necesitas?" (RN-04.16).
3. Cliente: "El gris". Paula: "¿Cuántos sacos?" → "20" → `agregar_item`.
4. La línea aparece resaltada; Paula la reconoce en una frase con el total (RN-04.2). Repite con la varilla.
5. Cliente: "Eso es todo". Paula pide nombre (`registrar_cliente`), ofrece empresa y correo (`pedir_correo`).
6. Paula dice todas las líneas (producto y cantidad) y el total, y pregunta "¿la confirmamos?" (RN-04.18). El cliente dice "sí" o toca "Confirmar cotización".
7. `finalizar_cotizacion` → Paula dice que el enlace está en pantalla y se despide → botón "Ver mi cotización" (RN-04.7).

## Criterios de aceptación
- **CA-04.1** Dado el flujo principal con los datos del Ejemplo A de SPEC-02, entonces la cotización finalizada tiene total 430.02 y folio con formato `COT-2026-NNNN`.
- **CA-04.2** Dado que el cliente pide cemento dos veces, entonces Paula pregunta sumar o reemplazar y queda una sola línea.
- **CA-04.3** Dada una cantidad de 2.5 en un producto sin `permite_decimal`, entonces no se agrega y Paula explica que se vende por unidad.
- **CA-04.4** Dado un producto con `multiplo` 10 y pedido de 25, entonces la respuesta es `multiplo_invalido` y Paula propone 20 o 30.
- **CA-04.5** Dado `finalizar_cotizacion` sin nombre de cliente, entonces se rechaza y Paula pide el nombre.
- **CA-04.6** Dadas dos cotizaciones finalizadas seguidas, entonces sus folios son consecutivos y sus tokens distintos.
- **CA-04.7** Dada una búsqueda con 4 resultados, entonces la pantalla muestra 3 tarjetas con imagen y sin existencias.
- **CA-04.8** Dado un celular de 360 px, entonces las líneas se ven sin tocar nada y sin desplazamiento horizontal, y el total permanece visible al desplazarlas.
- **CA-04.9** Dado cualquier cambio, entonces el total que dice Paula es igual al de la pantalla y al de la base.
- **CA-04.10** Dada una línea marcada sujeta a disponibilidad, entonces la etiqueta aparece en el panel en vivo.
- **CA-04.11** Dado que Paula intenta pasar un precio en la llamada a una tool, entonces el servidor lo ignora y usa el del catálogo.
- **CA-04.12** Dada la petición "necesito pintura" con 4 coincidencias, entonces Paula menciona hasta 3 opciones y no pregunta cantidad hasta que el cliente elige una.
- **CA-04.13** Dada la petición "20 sacos de cemento gris" con una sola coincidencia, dicha en una o en varias frases, entonces Paula lo agrega directo, sin preguntar cuál ni cuántos y sin pedir confirmación.

- **CA-04.14** Dada una cotización de 4 líneas, cuando Paula pregunta por la confirmación, entonces dice las 4 (producto y cantidad, sin montos por producto) y el total; dado "no", entonces `finalizar_cotizacion` no se llama.
- **CA-04.15** Dado un celular de 360 px, entonces los botones de acción miden al menos 48 px de alto y el contraste de todos los textos es de 4.5:1 o más, verificado con una herramienta automática de contraste.
- **CA-04.16** Dado un celular de 360×640, entonces el área de imagen está a la vista antes de cotizar, con sugerencias y con líneas, y la cotización no cambia de posición al cambiar su contenido.
- **CA-04.17** Dado un material agregado, entonces el área muestra su imagen; si no tiene `imagen_url` o la imagen no carga, muestra el marcador con su nombre.
- **CA-04.18** Dada una cotización con líneas, cuando el cliente agrega otro producto definido con cantidad, entonces Paula llama `agregar_item` sin preguntar antes y responde en una sola frase que no repite las líneas anteriores.
- **CA-04.19** Dado un cambio o la revisión final, sin que el cliente pida precios, entonces Paula no dice precios unitarios ni montos por producto.
- **CA-04.20** Dado un "no" en la revisión y un cambio, entonces Paula dice solo lo que cambió y el total, sin releer las demás líneas.
- **CA-04.21** Dada una cotización finalizada, entonces Paula solo dice que el enlace está en pantalla y se despide.
- **CA-04.22** Dado `estilo_venta = consultiva` y un cliente que pide comparar dos o más productos, entonces Paula los compara y la cotización no cambia hasta que el cliente elige.

## Fuera de alcance
Editar la cotización tocando la pantalla, varias cotizaciones por conversación, enviar la cotización por correo automáticamente, firma o aceptación del cliente en línea.

## Preguntas abiertas
Ninguna.
