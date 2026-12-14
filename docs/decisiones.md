# Log de decisiones

| ID | Fecha | Decisión | Motivo |
| --- | --- | --- | --- |
| DEC-01 | 2026-12-10 | Sin video ni cámara en la demo | Enfocar la demo en voz |
| DEC-02 | 2026-12-10 | Solo interfaz web por voz; WhatsApp fuera de alcance | Simplificar la primera demo |
| DEC-03 | 2026-12-10 | Stack: TypeScript, monorepo pnpm, Fastify, Vite sin framework, Supabase + Drizzle, Gemini Live, Railway | Plan de desarrollo aprobado |
| DEC-04 | 2026-12-10 | El modelo nunca calcula precios; lo hace el servidor con tools | Evitar cotizaciones con montos inventados |
| DEC-05 | 2026-12-10 | Este proyecto define specs; la construcción se hace con Claude Code | Separar definición y desarrollo |
| DEC-06 | 2026-12-10 | Inventario y panel de administración propio entran a la demo (F-06, F-07) | Mostrar que el dueño actualiza existencias, precios y productos |
| DEC-07 | 2026-12-10 | La agente se llama Paula (femenino) | Identidad del producto |
| DEC-08 | 2026-12-10 | SPEC-01 Catálogo aprobada; edición del catálogo pasa del Table Editor al panel (SPEC-07) | Consecuencia de DEC-06 |
| DEC-09 | 2026-12-10 | Rubro del catálogo: materiales de construcción | Unidades variadas y descuentos por volumen fáciles de mostrar |
| DEC-10 | 2026-12-10 | Demo genérica con marca ficticia "Materiales Horizonte" (configurable) | Mostrarla a cualquier prospecto |
| DEC-11 | 2026-12-10 | Datos del cliente: nombre del contacto (obligatorio), empresa y correo (opcionales) | Menos fricción en la llamada |
| DEC-12 | 2026-12-10 | Panel con una sola contraseña de operador, sin usuarios ni roles | Suficiente para la demo |
| DEC-13 | 2026-12-10 | No existen cotizaciones sin líneas: el borrador nace con el primer producto (RN-02.10) | Evitar cotizaciones vacías |
| DEC-14 | 2026-12-10 | Sin descuento global por monto; el único descuento es por volumen | Simplificar reglas de precio |
| DEC-15 | 2026-12-10 | SPEC-02 Precios aprobada | Revisión de Dario |
| DEC-16 | 2026-12-10 | Se puede cotizar más de la existencia, marcado "sujeto a disponibilidad" | El vendedor confirma la cantidad final al facturar |
| DEC-17 | 2026-12-10 | Paula nunca revela existencias exactas; solo confirma si alcanza. Puede usar "quedan pocas unidades" ante consultas de solo precio cuando el estado real es bajo | Estrategia de escasez para impulsar la cotización |
| DEC-18 | 2026-12-10 | SPEC-06 Inventario aprobada | Revisión de Dario |
| DEC-19 | 2026-12-10 | SPEC-07 incluye el contrato de endpoints del panel | Claude Code implementa sin inventar rutas |
| DEC-20 | 2026-12-10 | Integración con inventario de bodega o tienda: futuro, no en la demo; los movimientos guardan `origen` para permitirla | Evitar ajustes manuales más adelante |
| DEC-21 | 2026-12-10 | Imágenes de producto dentro del alcance (una por producto, Supabase Storage) | Paula muestra lo que el cliente cotiza |
| DEC-22 | 2026-12-10 | Diseño mobile-first para la página de Paula y la cotización; panel responsivo | La demo se usará sobre todo desde celular |
| DEC-23 | 2026-12-10 | SPEC-07 Panel de administración aprobada | Revisión de Dario |
| DEC-24 | 2026-12-10 | Paula tutea, siempre profesional y respetuosa; nunca usa "vos" | Tono definido por Dario |
| DEC-25 | 2026-12-10 | El correo se escribe en un campo en pantalla, no se dicta | Dictar correos por voz es propenso a errores |
| DEC-26 | 2026-12-10 | SPEC-03 Conversación por voz aprobada | Revisión de Dario |
| DEC-27 | 2026-12-11 | Paula define el producto exacto antes de preguntar la cantidad; ante peticiones genéricas ofrece hasta 3 opciones | Evitar cotizar el producto equivocado |
| DEC-28 | 2026-12-11 | El panel en vivo de la cotización es de solo lectura; los cambios se hacen por voz | Centrar la demo en la voz |
| DEC-29 | 2026-12-11 | SPEC-04 Armado de la cotización aprobada | Revisión de Dario |
| DEC-30 | 2026-12-11 | Datos de contacto ficticios; todos los correos de ejemplo y de prueba usan @yopmail.com. Envío de correos queda para una segunda fase | Revisar bandejas de prueba sin cuentas reales |
| DEC-31 | 2026-12-11 | Orden de fases: 0 base, 1 Paula por texto, 2 voz web, 3 panel admin, 4 página de cotización y publicación | Validar primero la lógica y luego el mayor riesgo (voz); el panel y la publicación después |
| DEC-32 | 2026-12-11 | Node 26 LTS en lugar de 24 (ajusta DEC-03) | LTS vigente en diciembre de 2026; Node 26.15 instalado |
| DEC-33 | 2026-12-11 | Con cantidades decimales, el bruto de cada línea se redondea a centavos mitad arriba (complementa RN-02.5) | Mantener todos los montos en centavos exactos |
| DEC-34 | 2026-12-11 | En productos con permite_decimal, `multiplo` solo se valida si es mayor que 1; con multiplo 1 se acepta cualquier cantidad de hasta 3 decimales | Permitir 2.5 m³ sin que lo rechace la regla literal de multiplo_invalido |
| DEC-35 | 2026-12-11 | Vocabulario regional (grava, piedrín, ripio…) va en `sinonimos` (RN-01.6), sin columna aparte; la búsqueda devuelve `coincidio_sinonimo` y ignora palabras vacías en consultas de varias palabras | La demo se adapta al país donde se implemente; Paula aclara el nombre oficial sin inventar equivalencias |
| DEC-36 | 2026-12-11 | Micrófono en "presionar para hablar" por defecto, con "Conversación continua" opcional (el modo de micrófono lo reemplaza DEC-43) | El ruido de obra causa turnos falsos con micrófono abierto (SPEC-03 RN-03.20, RN-03.21) |
| DEC-37 | 2026-12-11 | Paula confirma la cotización en voz y en pantalla antes de finalizarla | Evitar cotizaciones con líneas equivocadas (SPEC-04 RN-04.18) |
| DEC-38 | 2026-12-11 | Botón "Prefiero escribir" como respaldo de la voz | Ruido, fallas de micrófono o preferencia del cliente (SPEC-03 RN-03.24) |
| DEC-39 | 2026-12-11 | Propuesto por Claude y aprobado por Dario (2026-12-12): tonos de estado, frase de espera, vocabulario regional, botones de 48 px y contraste 4.5:1 | Buenas prácticas de diseño de voz para usuarios de construcción (SPEC-03 RN-03.22, RN-03.23, RN-03.25; SPEC-04 RN-04.19) |
| DEC-40 | 2026-12-12 | (Reemplazada por DEC-43) "Conversación continua" es el modo de micrófono por defecto y "presionar para hablar" la opción secundaria (reemplaza esa parte de DEC-36). Quien ya eligió un modo en su dispositivo lo conserva | Pedido y aprobado por Dario tras probar en celular |
| DEC-41 | 2026-12-12 | Interfaz de Paula simplificada: no se muestra la conversación (se sigue guardando en `mensajes`), los materiales cotizados son el contenido principal con el total siempre visible (reemplaza la hoja inferior de SPEC-04 RN-04.9) y el modo de micrófono se elige con una sola casilla "Presionar para hablar", desmarcada por defecto | Pedido y aprobado por Dario tras probar en celular: lo más simple y fácil posible |
| DEC-42 | 2026-12-12 | La página deja siempre un área fija para ver las imágenes de los materiales: sugerencias, último material agregado o cambiado, o un marcador; las tarjetas de sugerencias viven en esa área (SPEC-04 RN-04.20, RN-04.21) | Pedido por Dario: el cliente siempre debe poder ver el material del que se habla |
| DEC-43 | 2026-12-12 | Se elimina "presionar para hablar" y el parámetro `modo_microfono_defecto` (reemplaza DEC-40 y el modo de micrófono de DEC-36 y DEC-41; `umbral_voz` de DEC-36 sigue). Al iniciar queda una barra fija con tres botones: micrófono (activo por defecto, silenciable), "Prefiero escribir" y "Hablar con una asesora". Con el micrófono silenciado por el cliente no hay aviso ni cierre por silencio; sí aplica `duracion_max_min` (SPEC-03 RN-03.20, RN-03.11, RN-03.26) | Pedido y aprobado por Dario: controles más claros que un modo de micrófono |
| DEC-44 | 2026-12-12 | Un producto definido con cantidad se agrega sin pedir confirmación; Paula lo reconoce en una frase sin repetir la lista, que se lee solo en la confirmación final de DEC-37 (cambia SPEC-04 RN-04.2, RN-04.17 y CA-04.13) | Pedido y aprobado por Dario: la conversación se sentía repetitiva |
| DEC-45 | 2026-12-13 | El saludo inicial no se interrumpe con la voz: el servidor no envía el micrófono a Gemini hasta que el saludo termina de sonar (excepción a SPEC-03 RN-03.8; lo escrito sí puede cortarlo) | Aprobado por Dario: el saludo se cortaba y se repetía por ruido o eco al empezar (RN-03.21) |
| DEC-46 | 2026-12-13 | Paula no dice montos por producto salvo que el cliente los pida; hay una única revisión final con todas las líneas (producto y cantidad) y el total con IVA; tras un cambio dice solo lo cambiado y el total; al finalizar solo menciona el enlace en pantalla y se despide; un producto exacto con cantidad, aunque llegue en varias frases, se agrega sin confirmar (cambia SPEC-04 RN-04.2, RN-04.3, RN-04.7, RN-04.17, RN-04.18, RN-04.18a y CA-04.14) | Pedido y aprobado por Dario: la conversación seguía repitiendo montos y pidiendo confirmaciones |
| DEC-47 | 2026-12-13 | Para la demo se acepta por ahora una mediana de latencia de respuesta de ~2.0 s frente a la meta de menos de 1.5 s (SPEC-03 CA-03.11), medida con 3 conversaciones y no con las 10 previstas; con eso se cierra T-2.6 y la FASE 2. La meta de producto.md y CA-03.11 no cambian | Aprobado por Dario para no detener la demo |
| DEC-48 | 2026-12-13 | Una cotización `vencida` no se puede marcar como `aceptada`: la API responde 422 (precisa SPEC-07 RN-07.14) | Propuesto por Claude y aprobado por Dario: no aceptar precios fuera de vigencia |
| DEC-49 | 2026-12-13 | `GET /api/admin/productos`, `GET /api/admin/cotizaciones` y `GET /api/admin/cotizaciones/:folio` devuelven `nombre_empresa` (amplía el contrato de SPEC-07) | Propuesto por Claude y aprobado por Dario: el panel muestra la marca configurada (RN-07.16) |
| DEC-50 | 2026-12-13 | Una cotización `aceptada` también pasa a `vencida` después de `vigente_hasta` (emisión + `vigencia_dias`), en la página, el PDF, el panel y sus filtros (precisa SPEC-02 RN-02.9, SPEC-05 RN-05.11 y SPEC-07 RN-07.14) | Aprobado por Dario: no acumular cotizaciones aceptadas sin facturar |
| DEC-51 | 2026-12-13 | Para escalar a otras industrias se despliega una instancia por industria o cliente (mismo código, Railway y Supabase propios); multiempresa en una sola app queda fuera | Aprobado por Dario: más simple y aislado para demos y piloto |
| DEC-52 | 2026-12-13 | Lo propio de cada rubro vive en un paquete de industria `verticales/<id>/` elegido con `VERTICAL`; el núcleo no cambia por industria (SPEC-08). Reemplaza la parte de DEC-09 que fija el rubro en el código | Aprobado por Dario: lanzar una industria = carpeta + despliegue |
| DEC-53 | 2026-12-13 | El trato del agente es configurable por paquete: tú (por defecto) o usted; el voseo sigue prohibido (precisa DEC-24) | Industrias como equipo médico o industrial suelen tratar de usted |
| DEC-54 | 2026-12-13 | Gemini Live sigue como único proveedor de voz, detrás de una interfaz `VoiceProvider`; otro proveedor se implementa solo cuando un cliente lo pida | Aprobado por Dario: dejar la puerta abierta sin duplicar trabajo |
| DEC-55 | 2026-12-13 | Meta de los próximos 2–3 meses: primer cliente piloto real; entran importación de catálogo, API de inventario y exportación de cotizaciones (SPEC-09, amplía DEC-20) | Aprobado por Dario |
| DEC-56 | 2026-12-13 | Moneda configurable por instancia (una sola, ISO 4217), con nombre del impuesto y zona horaria; cada cotización congela su moneda; sin conversión en vivo; las variantes de paquete convierten precios con una tasa fija al sembrar (SPEC-10). Reemplaza "otras monedas" en el fuera de alcance de SPEC-02 | Pedido de Dario: demos para México en pesos mexicanos |
| DEC-57 | 2026-12-13 | Orden de industrias: primero la del cliente piloto; si aún no hay, distribuidora B2B y luego repuestos automotrices | B2B prueba el mecanismo de paquetes; automotriz prueba número de parte y compatibilidad |
| DEC-58 | 2026-12-13 | Primer cliente: Compucenter de México, venta de escáneres de alto volumen para la digitalización de documentos físicos; paquete `compucenter-mx` (MXN, IVA 16 %, trato de usted). Resuelve SPEC-08 P-08.2 y define la industria de FASE-7 (DEC-57). SPEC-08 aprobada con este cambio | Aprobado por Dario |
| DEC-59 | 2026-12-13 | La importación de catálogo muestra los errores en un aviso modal con fila, SKU, campo, valor recibido y cómo corregirlo, con descarga de errores en CSV (SPEC-09 RN-09.2a, RN-09.2b) | Pedido de Dario: el operador debe saber exactamente qué corregir |
| DEC-60 | 2026-12-13 | En todas las monedas y países, las líneas se presentan sin impuesto y el impuesto solo se incluye en el total (resuelve SPEC-10 P-10.1; RN-02.6 sin cambios) | Aprobado por Dario |
