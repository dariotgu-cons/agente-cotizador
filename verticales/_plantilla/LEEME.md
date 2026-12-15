# Plantilla de paquete de industria (SPEC-08)

Copia esta carpeta a `verticales/<id>/`, ajusta los archivos y corre `pnpm vertical:validar <id>`.
`vertical.json` no admite comentarios; aquí se explica cada clave. Las claves desconocidas son error (RN-08.2).

- `id`: igual al nombre de la carpeta (minúsculas, números y guiones).
- `extiende`: id de un paquete base, o `null`. Una variante hereda todo y solo reemplaza los archivos que trae; `vertical.json` se fusiona por claves. No puede extender otra variante (RN-08.5).
- `tasa_conversion`: decimal como texto. Obligatoria si la variante cambia de moneda (SPEC-10 RN-10.11).
- `marca`: `nombre_empresa`, `logo` (ruta dentro del paquete, ej. `imagenes/logo.svg`), `color_primario` (#RRGGBB).
- `agente`: `nombre` y `voz` (voz de Gemini Live). `estilo_venta` (opcional): `directa` (por defecto) agrega en cuanto hay producto y cantidad; `consultiva` además indaga la necesidad antes de ofrecer y compara opciones sin agregarlas (RN-08.23).
- `region`: `pais` (ISO 2), `moneda` (una de USD, MXN, GTQ, HNL, NIO, CRC, DOP, PEN, COP), `zona_horaria` (IANA), `impuesto` (`nombre` y `pct` como fracción: "0.16"), contacto. Los correos de ejemplo son siempre `@yopmail.com` (DEC-30).
- `catalogo.formato_sku`: expresión regular del SKU. `unidades`: unidades permitidas. `atributos`: ficha técnica; cada uno agrega una columna a `catalogo.csv` (`clave`, `etiqueta`, `tipo` texto|numero|booleano, `buscable`, `para_modelo`).
- `modulos`: `codigos_alternos` agrega la columna `codigos`; `plazo_entrega` agrega `plazo_entrega_dias`; `compatibilidad_vehicular` permite `compatibilidades.csv`.
- `limites` (opcional): `sesiones_por_ip_hora` y `sesiones_simultaneas` (enteros positivos). Si faltan, el seed usa 60 y 20.
- `parametros` y `textos`: valores de configuración y textos de interfaz. No hay clave de trato: el agente siempre trata de tú profesional (DEC-61).

## Archivos
- `catalogo.csv`: columnas base `sku,nombre,descripcion,categoria,unidad,precio_base,cantidad_minima,multiplo,permite_decimal,sinonimos,existencia,existencia_minima,imagen_url` más una por atributo/módulo. Precio mayor que 0 con máximo 2 decimales; sinónimos separados por `|`; `imagen_url` es una ruta dentro del paquete o una ruta absoluta del sitio (`/img/...`).
- `reglas-precio.csv` (opcional): tramos por volumen.
- `compatibilidades.csv` (solo con el módulo vehicular).
- `dominio.md`: bloque de prompt del rubro. No puede llevar montos (cifras con símbolo de moneda o 2 decimales).
- `guion-ensayo.md`: conversaciones de prueba.
- `imagenes/`: logo e íconos.
