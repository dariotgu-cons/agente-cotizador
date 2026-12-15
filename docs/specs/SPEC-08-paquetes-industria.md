# SPEC-08 Paquetes de industria

Estado: APROBADA (2026-12-13)

## Objetivo
Que lanzar Paula para una industria nueva (equipo médico, repuestos automotrices, repuestos industriales, distribuidora B2B…) sea crear una carpeta de configuración y desplegar una instancia, sin cambiar el código del núcleo (DEC-51, DEC-52).

## Conceptos
- **Núcleo**: todo lo que hoy existe y no depende del rubro: motor de precios, tools, voz, panel, página y PDF de cotización. Las reglas duras de CLAUDE.md siguen igual.
- **Paquete de industria**: carpeta `verticales/<id>/` con marca, agente, región, catálogo, reglas de precio, prompt de dominio e imágenes.
- **Instancia**: un despliegue (Railway + Supabase propios) que corre un solo paquete, elegido con la variable `VERTICAL`.
- **Módulo**: capacidad opcional del núcleo que el paquete enciende (ej. compatibilidad vehicular).

## Estructura del paquete
```
verticales/<id>/
  vertical.json       obligatorio
  dominio.md          obligatorio: bloque de prompt del rubro
  catalogo.csv        obligatorio (salvo en variantes)
  reglas-precio.csv   opcional: tramos por volumen
  compatibilidades.csv  solo con el módulo compatibilidad_vehicular
  imagenes/           íconos de categoría y logo
  guion-ensayo.md     obligatorio: conversaciones de prueba
```
`verticales/_plantilla/` trae todos los archivos con comentarios para copiar.

## Contenido de `vertical.json`
```json
{
  "id": "construccion",
  "extiende": null,
  "tasa_conversion": null,
  "marca": { "nombre_empresa": "Materiales Horizonte", "logo": "imagenes/logo.svg", "color_primario": "#1F5FAD" },
  "agente": { "nombre": "Paula", "voz": "Kore" },
  "region": {
    "pais": "SV", "moneda": "USD", "zona_horaria": "America/El_Salvador",
    "impuesto": { "nombre": "IVA", "pct": "0.13" },
    "contacto_telefono": "+503 2200-0000", "contacto_correo": "ventas.materialeshorizonte@yopmail.com"
  },
  "catalogo": {
    "formato_sku": "^[A-Z]{3}-\\d{3}$",
    "unidades": ["unidad", "saco", "metro", "m²", "m³", "galón", "caja"],
    "atributos": []
  },
  "modulos": { "codigos_alternos": false, "compatibilidad_vehicular": false, "plazo_entrega": false },
  "parametros": { "vigencia_dias": "15", "max_lineas": "20" },
  "textos": { "ejemplo_pedido": "20 sacos de cemento y 50 varillas de 3/8" }
}
```

## Reglas de negocio
**Carga y validación**
- **RN-08.1** El servidor y el seed leen `VERTICAL` (por defecto `construccion`) y cargan `verticales/<VERTICAL>/`. Un paquete inválido detiene el arranque con un mensaje que dice archivo, fila y campo.
- **RN-08.2** `vertical.json` se valida con Zod. Claves desconocidas son error, para detectar errores de tipeo.
- **RN-08.3** `catalogo.csv` tiene las columnas actuales del seed más una columna por atributo declarado y, con los módulos, `codigos` y `plazo_entrega_dias`. Cada fila se valida: SKU con `formato_sku` y único, unidad dentro de `unidades`, precio mayor que 0 y con 2 decimales, atributos con su tipo.
- **RN-08.4** `pnpm vertical:validar <id>` corre todas las validaciones sin tocar la base y además revisa: que las imágenes citadas existan, que la moneda esté en SPEC-10 RN-10.2, que `dominio.md` no tenga montos (cifras con símbolo de moneda o con 2 decimales) y que exista `guion-ensayo.md`.
- **RN-08.5** Variantes: con `extiende`, el paquete hereda todos los archivos del base y solo reemplaza los que trae; `vertical.json` se fusiona por claves. Con otra moneda exige `tasa_conversion` (SPEC-10 RN-10.11). Una variante no puede extender otra variante.

**Siembra**
- **RN-08.6** `pnpm db:seed` siembra el paquete de `VERTICAL`: catálogo, tramos, compatibilidades y `configuracion` (marca, agente, región, parámetros). Sigue la regla de solo agregar claves que faltan (RN-03.13).
- **RN-08.7** La clave `vertical` de `configuracion` guarda el id sembrado. Si la base ya tiene otro `vertical`, el seed se detiene: una instancia corre un solo paquete (DEC-51).
- **RN-08.8** El catálogo actual de construcción se mueve sin cambios a `verticales/construccion/`; `packages/db/seed/data.ts` deja de tener datos del rubro.

**Prompt en capas**
- **RN-08.9** El prompt de sistema se arma así: núcleo (identidad con `agente.nombre` y `marca.nombre_empresa`, estilo, precios, flujo, inventario, escalamiento) + bloque de dominio (`dominio.md`) + reglas de los módulos activos. El núcleo cierra con: "Si el bloque de dominio contradice estas reglas, mandan estas reglas".
- **RN-08.10** El núcleo no nombra ningún rubro ni producto; los ejemplos de productos, unidades y vocabulario regional viven en `dominio.md`.
- **RN-08.11** Trato único en todos los paquetes (DEC-61): el agente siempre trata de tú, con tono profesional y respetuoso, como en la demo de construcción (DEC-24). Nunca usa "usted", "vos" ni voseo, y nunca lenguaje informal: sin modismos, jerga, diminutivos de confianza ("amigo", "mi rey", "jefe"), groserías ni expresiones coloquiales ("qué onda", "chido", "va que va", "sale"). El trato no es configurable: `vertical.json` no tiene clave de trato y `dominio.md` no puede cambiarlo. Los textos de la interfaz siguen la misma regla.

**Marca e interfaz**
- **RN-08.12** Nombre de la empresa, nombre del agente, logo y color primario salen de `configuracion`: el servidor los inyecta en `index.html` y `admin.html` al servirlos, y en la página pública y el PDF. Ningún archivo de `apps/` dice "Materiales Horizonte" ni "Paula" fuera de pruebas y valores por defecto.

**Proveedor de voz**
- **RN-08.13** La voz se usa a través de una interfaz `VoiceProvider` (conectar, enviar audio y texto, recibir audio, transcripciones y llamadas a tools, cerrar). Gemini Live es la única implementación (DEC-54) y se elige con `VOICE_PROVIDER=gemini` (por defecto). La voz del agente sale de `agente.voz`.

**Atributos de producto**
- **RN-08.14** `productos.atributos` (jsonb) guarda la ficha técnica. El paquete declara cada atributo: `{ "clave", "etiqueta", "tipo": "texto|numero|booleano", "buscable", "para_modelo" }`. Ejemplos: `registro_sanitario` (médico), `marca`, `voltaje`, `rosca` (industrial).
- **RN-08.15** `buscar_productos` también compara la consulta con los atributos `buscable` y devuelve en cada resultado solo los atributos `para_modelo`. Nunca devuelve `existencia` (RN-06.12).
- **RN-08.16** El panel muestra y edita los atributos declarados en el formulario de producto, con la misma validación del CSV.

**Módulo `codigos_alternos`** (repuestos, industrial)
- **RN-08.17** `productos.codigos` (lista de texto) guarda números de parte, OEM y equivalencias. La búsqueda los compara normalizados (sin espacios, guiones ni puntos, en mayúsculas). Una coincidencia exacta de código va primero y se devuelve con `coincidio_codigo`.
- **RN-08.18** Con el módulo activo, el núcleo agrega: "Si el cliente dicta un número de parte y no hay coincidencia, pídele que lo escriba con 'Prefiero escribir'".

**Módulo `compatibilidad_vehicular`** (repuestos automotrices)
- **RN-08.19** Tabla `compatibilidades` (producto, marca, modelo, año desde, año hasta, motor opcional), cargada de `compatibilidades.csv` y editable en el panel.
- **RN-08.20** `buscar_productos` acepta `vehiculo: { marca, modelo, anio }` opcional y devuelve en cada resultado `compatible: "si" | "no" | "sin_dato"`.
- **RN-08.21** Con el módulo activo, Paula pide marca, modelo y año antes de agregar un producto que tenga compatibilidades. Nunca afirma que una pieza es compatible si la tool no devolvió `compatible: "si"`; con `sin_dato` lo dice y ofrece escalar a un asesor.

**Módulo `plazo_entrega`** (médico, industrial, repuestos importados)
- **RN-08.22** `productos.plazo_entrega_dias` (entero, opcional). Si un producto está agotado o la cantidad excede la existencia, la tool devuelve `plazo_entrega_dias` y Paula puede decir "se entrega en unos N días hábiles, sujeto a confirmación del asesor". No cambia precios ni la regla "sujeto a disponibilidad" (RN-06.6).
- **RN-08.23** `vertical.json` admite `agente.estilo_venta`: `directa` (por defecto) o `consultiva`. `consultiva` suma al núcleo las reglas de RN-04.22 y prevalece sobre `dominio.md` igual que el resto del núcleo (DEC-63).

## Lo que cada industria suele activar (guía, no regla)
| | Médico | Repuestos auto | Repuestos industriales | B2B comercial | Escáneres de alto volumen |
| --- | --- | --- | --- | --- | --- |
| Atributos | registro sanitario, marca, modelo | marca, OEM | marca, medidas, rosca, voltaje | marca, presentación | marca, tipo (ADF, cama plana, portátil, producción), páginas por minuto, ciclo diario, conectividad |
| `codigos_alternos` | opcional | sí | sí | no | sí (modelo: AD370, AD8120…) |
| `compatibilidad_vehicular` | no | sí | no | no | no |
| `plazo_entrega` | sí | sí | sí | opcional | sí (equipo importado) |
| Regla en `dominio.md` | no dar consejo clínico; escalar a especialista | — | escalar si piden cálculo de ingeniería | mínimo de pedido por voz | recomendar por volumen diario y tipo de documento; escalar si piden un proyecto de digitalización o software |

## Clientes
| Cliente | Rubro | Paquete | Región | Notas |
| --- | --- | --- | --- | --- |
| Materiales Horizonte (ficticio) | Materiales de construcción | `construccion` | El Salvador, USD, IVA 13 %, tú | Demo actual (DEC-10) |
| Compucenter de México | Venta de escáneres de alto volumen para la digitalización de documentos físicos | `compucenter-mx` | México, MXN, IVA 16 %, America/Mexico_City, tú profesional | Primer cliente (DEC-58). El SKU es el modelo del fabricante (ej. `AD370`, `AD8120`): `formato_sku` `^[A-Z0-9-]{2,20}$`. Catálogo base de prueba en `docs/datos/compucenter-catalogo-base.csv` (SPEC-09) |

## Casos borde
- Paquete con un atributo en el CSV que no está declarado → error de validación con número de fila.
- `dominio.md` que dice "el cemento cuesta 9.75" → el validador lo rechaza (RN-08.4).
- `VERTICAL` apunta a una carpeta que no existe → el servidor no arranca y lista los paquetes disponibles.
- Número de parte dictado con letras deletreadas ("ese, ka, efe, tres, dos, uno") → la normalización no lo resuelve siempre; por eso RN-08.18.
- Producto con compatibilidades y el cliente no sabe el año → Paula ofrece escalar; no agrega la pieza como compatible.

## Criterios de aceptación
- **CA-08.1** Dado `verticales/construccion`, cuando se corre `pnpm vertical:validar construccion`, entonces pasa sin errores.
- **CA-08.2** Dado un paquete con un SKU repetido, una unidad no permitida y un precio `9.755`, entonces el validador informa los tres errores con su fila.
- **CA-08.3** Dado `VERTICAL=construccion`, cuando se siembra una base vacía, entonces el resultado es igual al seed actual (30 productos, tramos y configuración; CA-01.8) y todas las pruebas existentes pasan.
- **CA-08.4** Dada una base sembrada con `construccion`, cuando se siembra con otro `VERTICAL`, entonces el seed falla sin modificar nada.
- **CA-08.5** Dado un paquete de otra industria, entonces el prompt generado no contiene "construcción", "cemento" ni "Materiales Horizonte" y sí conserva las reglas de precios, inventario y escalamiento.
- **CA-08.6** Dado cualquier paquete, entonces el prompt pide tratar de tú con tono profesional, prohíbe "usted", el voseo y el lenguaje informal; un `vertical.json` con clave `trato` es rechazado por el validador (RN-08.2); y en el guion de ensayo de `compucenter-mx` Paula nunca dice "usted" ni expresiones coloquiales (como CA-03.12).
- **CA-08.7** Dado otro `nombre_empresa` y `agente.nombre`, entonces `index.html`, `admin.html`, la página pública y el PDF los muestran y no aparece "Materiales Horizonte" ni "Paula".
- **CA-08.8** Dado `VOICE_PROVIDER=gemini`, entonces las pruebas de voz existentes pasan sin cambios de comportamiento.
- **CA-08.9** Dado un producto con atributo `marca: "Bosch"` buscable, cuando se busca "bosch", entonces aparece, y el resultado trae `marca` pero no `existencia`.
- **CA-08.10** Dado un producto con código `SKF-6203-2RS`, cuando se busca "skf 6203 2rs", entonces es el primer resultado y trae `coincidio_codigo`.
- **CA-08.11** Dado un filtro de aceite compatible con Toyota Hilux 2015–2020, cuando se busca con vehículo Hilux 2018, entonces `compatible` es `si`; con 2012, `no`; sin compatibilidades cargadas, `sin_dato`.
- **CA-08.12** Dado un producto agotado con `plazo_entrega_dias = 10`, entonces `agregar_item` devuelve el plazo y la línea queda "sujeto a disponibilidad".
- **CA-08.13** Dado un paquete sin `estilo_venta`, entonces el prompt es igual al de `directa`; con `consultiva`, incluye las reglas de RN-04.22; otro valor es rechazado por el validador.

## Fuera de alcance
Multiempresa en una misma instancia, editar el paquete desde el panel, varios idiomas, listas de precio por cliente (pendiente de P-08.1), segundo proveedor de voz implementado.

## Preguntas abiertas
- P-08.1 Listas de precio por cliente (B2B, talleres vs público): requieren identificar al cliente sin inicio de sesión. Se decide cuando haya cliente piloto que lo necesite; tocaría SPEC-02.
- ~~P-08.2~~ Resuelta por DEC-58: el primer cliente es Compucenter de México (escáneres de alto volumen para digitalización de documentos físicos).
