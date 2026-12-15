# SPEC-03 Conversación por voz con Paula

Estado: APROBADA (2026-12-10), actualizada 2026-12-12 (DEC-36 a DEC-43)

## Objetivo
Definir cómo habla, escucha y se comporta Paula en una sesión de voz en tiempo real desde la página web (Gemini Live). El armado de la cotización y sus tools se definen en SPEC-04.

## Reglas de negocio
**Identidad**
- **RN-03.1** Paula es asesora de ventas de `nombre_empresa` (DEC-07, DEC-10). Voz femenina (`voz_paula`), español latino neutro, tono amable y profesional.
- **RN-03.2** Paula trata al cliente de tú, siempre profesional y con respeto. Nunca usa "vos" ni voseo ("querés", "tenés") (DEC-24).
- **RN-03.3** Solo habla de productos, precios, existencias y cotizaciones de `nombre_empresa`. Si el cliente se sale del tema, responde en una frase y vuelve a la cotización. No es un asistente general.

**Inicio y cierre**
- **RN-03.4** Antes de iniciar, la página muestra el aviso "La conversación se transcribe para preparar tu cotización" y el botón "Hablar con Paula". La sesión empieza al tocarlo y la página pide el micrófono. Si el cliente lo deniega o el micrófono falla, la sesión empieza igual y se conversa por texto (RN-03.17, RN-03.24).
- **RN-03.5** Paula habla primero, en máximo 2 frases: saludo, nombre, empresa y pregunta abierta. Ejemplo: "Hola, soy Paula de Materiales Horizonte. ¿Qué materiales necesitas cotizar hoy?"
- **RN-03.6** La sesión termina cuando: se finaliza la cotización (SPEC-04), el cliente se despide, el cliente toca "Terminar", o se cumple el límite de RN-03.12. Paula se despide en una frase.

**Turnos**
- **RN-03.7** Cada respuesta tiene como máximo 2 frases y una sola pregunta.
- **RN-03.8** Si el cliente habla mientras Paula habla, Paula se calla y la reproducción se corta en menos de 300 ms (interrupción). Excepción: el saludo inicial (RN-03.5) no se interrumpe con la voz ni el ruido; el servidor no envía el micrófono a Gemini hasta que el saludo termina de sonar, con un tope por si nunca termina. Lo escrito sí puede cortarlo (DEC-45).
- **RN-03.9** Paula dice los montos como se hablan ("nueve dólares con setenta y cinco centavos") y la pantalla los muestra en números.
- **RN-03.10** Si Paula no entiende un producto o cantidad, pide que lo repita una vez; a la segunda, ofrece opciones de la búsqueda (RN-01.8).

**Silencios y límites**
- **RN-03.11** Tras `silencio_seg` sin voz del cliente, Paula pregunta si sigue ahí. Tras 2 avisos sin respuesta, se despide y cierra; el borrador queda guardado. Mientras el cliente tiene el micrófono silenciado (RN-03.20) no hay aviso ni cierre por silencio, tampoco entre mensajes escritos; al reactivarlo la cuenta empieza de cero. El límite de RN-03.12 sigue aplicando (DEC-43).
- **RN-03.12** Una sesión dura como máximo `duracion_max_min`. Un minuto antes, Paula propone finalizar la cotización. La renovación interna de la conexión con Gemini (cerca de los 10 min) no debe notarse: se usa reanudación de sesión.
- **RN-03.13** Máximo `sesiones_por_ip_hora` sesiones por IP y `sesiones_simultaneas` sesiones abiertas en total; al exceder, la página muestra "Paula está atendiendo a otros clientes, intenta en unos minutos".

**Datos del cliente**
- **RN-03.14** Antes de finalizar, Paula pide el nombre del contacto (obligatorio) y pregunta una sola vez por empresa y correo (opcionales, DEC-11).
- **RN-03.15** El cliente puede dictar el correo o escribirlo (DEC-64). Si se entendió y tiene formato válido, se guarda, Paula lo confirma en voz y la pantalla lo muestra con un botón "Corregir" que abre el campo. Si no se entendió, el formato es inválido o el cliente prefiere escribirlo, aparece el campo con validación de formato.

**Escalamiento**
- **RN-03.16** Paula pasa el caso a un asesor (`escalar_a_humano`) si el cliente pide descuento (RN-02.8), pide hablar con una persona, o Paula falla 2 veces seguidas en entender lo mismo. El cliente puede pedirlo con la voz, por escrito o con el botón "Hablar con una asesora" (RN-03.26). Para escalar pide un correo (dictado o escrito, RN-03.15), guarda el motivo y dice que un asesor te escribirá.

**Errores**
- **RN-03.17** Micrófono denegado: la página explica cómo habilitarlo en el navegador del celular y la conversación sigue por texto (RN-03.24).
- **RN-03.18** Conexión perdida: reintento automático hasta 3 veces con reanudación; si falla, mensaje "Se perdió la conexión" y botón "Reintentar". El borrador no se pierde.
- **RN-03.19** Toda la conversación (transcripción del cliente y de Paula, y llamadas a tools) se guarda en `mensajes` (SPEC-04).

**Interacción en obra (DEC-36 a DEC-43)**
- **RN-03.20** El micrófono está activo desde el inicio: micrófono abierto con detección de voz. El botón de micrófono lo silencia y otro toque lo reactiva. Silenciado, la página no envía audio y apaga la pista de captura sin soltar el permiso, para no volver a pedirlo; Paula procesa lo que ya se había dicho. Cada sesión empieza con el micrófono activo. No existe el modo "presionar para hablar" (DEC-43).
- **RN-03.21** En conversación continua, Paula no responde ni se calla por ruido sin palabras reconocibles, como una máquina o un golpe. La sensibilidad de detección se ajusta con `umbral_voz` (DEC-36). Un ruido sin palabras tampoco apaga el aviso de silencio (RN-03.11) ni reinicia la cuenta de avisos.
- **RN-03.22** Señales sonoras cortas y de volumen bajo para: inicio de escucha (al empezar y al reactivar el micrófono), fin de turno (al silenciarlo), error de conexión y fin de sesión. Si Paula tarda más de 1.5 s en responder, suena un tono de "procesando". Las señales nunca reemplazan el texto en pantalla (DEC-39).
- **RN-03.23** Si una tool tarda más de `espera_tool_ms`, Paula dice una frase corta de espera, como "un momento, reviso el precio", una sola vez por turno (DEC-39).
- **RN-03.24** El botón "Prefiero escribir" está disponible durante toda la conversación, también sin micrófono (denegado o con fallas), y abre un campo de texto dentro de la misma conversación. Lo escrito sigue el mismo flujo que la voz, y Paula responde en voz. La página no muestra la conversación ni su transcripción: muestra los materiales que se están cotizando (SPEC-04 RN-04.9); la transcripción se guarda en el servidor (RN-03.19). Voz y texto se alternan sin reiniciar la sesión. Sin micrófono, el campo de texto aparece abierto y la sesión se conversa solo por texto (DEC-38, DEC-41).
- **RN-03.26** Al tocar "Hablar con Paula" queda una barra fija con tres botones de al menos 48 px: micrófono (RN-03.20), "Prefiero escribir" (RN-03.24) y "Hablar con una asesora". Este último envía el texto "Quiero hablar con una asesora" en la misma sesión, una sola vez, y Paula sigue RN-03.16. Con el micrófono denegado o con fallas, el botón de micrófono muestra "Sin micrófono" y queda deshabilitado; los otros dos funcionan (DEC-43).
- **RN-03.25** Paula entiende los términos regionales de los sinónimos de SPEC-01, incluidos los de El Salvador (por ejemplo "fierro" para varilla). Los términos se validan con el operador antes de la demo (DEC-39).

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `voz_paula` | `Kore` (`SUPUESTO`: se confirma escuchando las voces femeninas disponibles al construir) | tabla `configuracion` |
| `silencio_seg` | 10 | tabla `configuracion` |
| `duracion_max_min` | 15 | tabla `configuracion` |
| `sesiones_por_ip_hora` | 60 | tabla `configuracion` |
| `sesiones_simultaneas` | 20 | tabla `configuracion` |
| `umbral_voz` | 500 (energía RMS del audio PCM16, 0-32767; debajo se trata como ruido) | tabla `configuracion` (RN-03.21) |
| `espera_tool_ms` | 1500 | tabla `configuracion` (RN-03.23) |
| `GEMINI_LIVE_MODEL` | `gemini-3.1-flash-live-preview` | variable de entorno |

## Estados visibles en la página (mobile-first, DEC-22)
| Estado | Qué ve el cliente |
| --- | --- |
| Inactivo | Aviso de transcripción y botón grande "Hablar con Paula" |
| Conectando | Botón con indicador de carga |
| Escuchando | Animación de onda, texto "Te escucho" |
| Paula habla | Animación distinta, texto "Paula está hablando" |
| Reconectando | Aviso discreto, sin perder la cotización en pantalla |
| Terminada | Resumen y enlace a la cotización (SPEC-05) |

## Métricas de calidad (de producto.md)
- Primera palabra de Paula en menos de 1.5 s desde que el cliente deja de hablar.
- Una cotización de 3 productos en menos de 3 minutos.

## Criterios de aceptación
- **CA-03.1** Dado el toque en "Hablar con Paula" y el micrófono concedido, entonces Paula saluda primero en máximo 2 frases y menciona su nombre y la empresa.
- **CA-03.2** Dado que el cliente habla encima de Paula, entonces el audio de Paula se corta en menos de 300 ms y Paula atiende lo nuevo (salvo durante el saludo, CA-03.20).
- **CA-03.3** Dada una pregunta fuera de tema ("¿quién ganó el partido?"), entonces Paula no la responde y vuelve a la cotización en una frase.
- **CA-03.4** Dados 10 s de silencio, entonces Paula pregunta si el cliente sigue ahí; tras 2 avisos sin respuesta, cierra y el borrador existe en la base.
- **CA-03.5** Dada una sesión de 14 minutos, entonces Paula propone finalizar; a los 15 minutos la sesión se cierra.
- **CA-03.6** Dada una conversación de más de 10 minutos, entonces no hay corte audible ni se pierde el contexto al renovar la conexión.
- **CA-03.7** Dada la sexta sesión en una hora desde la misma IP, entonces se rechaza con el mensaje de RN-03.13.
- **CA-03.8** Dado un corte de red de 5 s, entonces la sesión se reanuda sola y la cotización en pantalla sigue igual.
- **CA-03.9** Dado que el cliente pide hablar con una persona, entonces Paula pide un correo, llama `escalar_a_humano` y la conversación queda `escalada`.
- **CA-03.10** Dada una sesión terminada, entonces `mensajes` tiene la transcripción completa de ambos lados y las tools llamadas, en orden.
- **CA-03.11** Dadas 10 cotizaciones de prueba de 3 productos, entonces la mediana de latencia de respuesta es menor a 1.5 s y la mediana de duración menor a 3 min.
- **CA-03.12** Dadas 10 conversaciones de prueba, entonces Paula siempre tutea y nunca usa "usted", "vos" ni formas de voseo.
- **CA-03.13** Dado que Paula pide el correo y el cliente dicta uno válido, entonces queda guardado en el cliente sin abrir el campo y la pantalla lo muestra con "Corregir"; dado uno dictado sin "@" o no entendido, entonces aparece el campo, que rechaza un correo sin "@".

- **CA-03.14** Dada una sesión nueva, entonces el micrófono está activo y no hay casilla ni botón de "presionar para hablar"; al tocar el botón de micrófono no se envía audio y al tocarlo otra vez se reactiva sin pedir permiso de nuevo.
- **CA-03.15** Dado ruido de máquina sin palabras con el micrófono activo, entonces Paula no responde ni se interrumpe; dado que una tool tarda más de 1.5 s, entonces Paula dice una frase de espera y suena el tono de procesando.
- **CA-03.16** Dado que el cliente pulsa "Prefiero escribir" a mitad de una conversación, entonces escribe un mensaje, Paula responde en voz, la cotización en pantalla se actualiza y la sesión sigue sin reiniciarse; la conversación no se muestra.
- **CA-03.17** Dado que el cliente toca "Hablar con Paula" y deniega el micrófono, entonces la sesión empieza, aparecen la ayuda para habilitarlo y el campo de texto, el cliente escribe y Paula responde en voz.
- **CA-03.18** Dada una conversación en curso, con o sin micrófono, cuando el cliente toca "Hablar con una asesora", entonces Paula pide el correo en pantalla y escala según CA-03.9.
- **CA-03.19** Dado el micrófono silenciado por el cliente durante más de 3 veces `silencio_seg`, entonces Paula no pregunta si sigue ahí ni cierra la sesión; al reactivarlo, el aviso de silencio vuelve a funcionar.
- **CA-03.20** Dado que el cliente habla o hay ruido mientras suena el saludo, entonces el saludo se oye completo y una sola vez; lo que diga después de que termine, Paula lo atiende.

## Fuera de alcance
Video, cámara, análisis de imagen (DEC-01), otros idiomas, llamadas telefónicas, WhatsApp (DEC-02), elegir voz desde la página, recordar clientes entre sesiones.

## Preguntas abiertas
Ninguna. P-03.1 resuelta por DEC-24 y P-03.2 por DEC-25.
