# SPEC-10 Moneda y región

Estado: APROBADA (2026-12-13)

## Objetivo
Que cada instancia de Paula trabaje en la moneda, el impuesto y la zona horaria de su país (por ejemplo, una demo para México en pesos mexicanos con IVA 16 %), sin tocar código y sin que el modelo calcule ni convierta montos (DEC-04, DEC-56).

## Reglas de negocio
**Moneda**
- **RN-10.1** Cada instancia trabaja en una sola moneda, identificada por su código ISO 4217 en la clave `moneda` de `configuracion`. El valor sale del paquete de industria (SPEC-08, `region.moneda`). No hay conversión en vivo ni varias monedas en la misma instancia.
- **RN-10.2** Monedas soportadas, definidas en código en una tabla única (`packages/agent/src/monedas.ts`). Todas con 2 decimales:

| Código | Símbolo | Nombre hablado | Centavos | Miles / decimales | Ejemplo |
| --- | --- | --- | --- | --- | --- |
| USD | $ | dólar / dólares | centavo / centavos | , / . | $1,246.67 |
| MXN | $ | peso / pesos | centavo / centavos | , / . | $1,246.67 |
| GTQ | Q | quetzal / quetzales | centavo / centavos | , / . | Q1,246.67 |
| HNL | L | lempira / lempiras | centavo / centavos | , / . | L1,246.67 |
| NIO | C$ | córdoba / córdobas | centavo / centavos | , / . | C$1,246.67 |
| CRC | ₡ | colón / colones | céntimo / céntimos | . / , | ₡1.246,67 |
| DOP | RD$ | peso / pesos | centavo / centavos | , / . | RD$1,246.67 |
| PEN | S/ | sol / soles | céntimo / céntimos | , / . | S/1,246.67 |
| COP | $ | peso / pesos | centavo / centavos | . / , | $1.246,67 |

  Una moneda fuera de la tabla se rechaza al validar el paquete (RN-08.4). Monedas sin decimales (CLP, JPY) quedan fuera de alcance.
- **RN-10.3** La moneda no se cambia desde el panel: se muestra como dato de solo lectura. El seed rechaza cambiar `moneda` en una base que ya tiene cotizaciones; para otra moneda se levanta otra instancia (DEC-51).
- **RN-10.4** Cada cotización guarda su moneda (`cotizaciones.moneda`, texto ISO) al crearse el borrador y no cambia después. La página, el PDF, el panel y las tools muestran la moneda guardada en la cotización, no la de `configuracion`. La migración llena con `USD` las cotizaciones existentes.
- **RN-10.5** Los precios del catálogo están en la moneda de la instancia. `precio_base` y todos los montos siguen en `numeric(12,2)` y en centavos enteros en código; `calcularCotizacion` no cambia.

**Impuesto**
- **RN-10.6** El impuesto tiene nombre (`impuesto_nombre`: IVA, ISV, ITBIS, IGV…) y porcentaje (`iva_pct`). Todos los textos que hoy dicen "IVA" usan `impuesto_nombre`: Paula ("más ISV", "ISV incluido"), página, PDF y panel. La cotización guarda el porcentaje aplicado (`iva_pct`, ya existe) y el nombre (`impuesto_nombre`, columna nueva, `IVA` para las existentes).

**Zona horaria**
- **RN-10.7** La fecha de negocio (vigencia de reglas de precio, `vigente_hasta`, año del folio, filtros del panel) se calcula en la zona horaria IANA de `zona_horaria` (ej. `America/Mexico_City`). Reemplaza toda mención fija a `America/El_Salvador` (SPEC-02 RN-02.3 y código).

**Voz**
- **RN-10.8** El prompt núcleo usa el nombre hablado de la moneda: "Di los montos como se hablan: ciento sesenta y ocho pesos con diecinueve centavos". Las respuestas de las tools que llevan montos incluyen `moneda` (código ISO). El modelo sigue sin calcular ni convertir (DEC-04).

**Formato en pantalla**
- **RN-10.9** Un único formateador de dinero por moneda (símbolo, separadores, 2 decimales) usado por la página de Paula, el panel, la página pública y el PDF. Reemplaza los formateadores con `$` fijo.
- **RN-10.10** Etiquetas y notas usan la moneda: "Total (MXN)" y la nota "Precios en pesos mexicanos (MXN)." (reemplaza el texto fijo de SPEC-05 RN-05.7 y RN-05.8).

**Paquete variante con tasa fija**
- **RN-10.11** Un paquete puede extender otro y declarar otra moneda con `tasa_conversion` (decimal como texto, hasta 6 decimales). Al sembrar, cada `precio_base` se convierte: `redondear(precio_base × tasa_conversion)`, a 2 decimales, mitad hacia arriba (RN-02.5). Los porcentajes de los tramos y las cantidades no cambian. La tasa es fija, queda escrita en el paquete y no se actualiza sola.

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `moneda` | USD | `configuracion`, desde `region.moneda` del paquete |
| `impuesto_nombre` | IVA | `configuracion`, desde `region.impuesto.nombre` |
| `iva_pct` | 0.13 | `configuracion`, desde `region.impuesto.pct` |
| `zona_horaria` | America/El_Salvador | `configuracion`, desde `region.zona_horaria` |
| Tabla de monedas | ver RN-10.2 | código (`monedas.ts`) |

## Ejemplo resuelto (referencia de las pruebas)
**Ejemplo A-MX**: variante `construccion-mx` con tasa de ejemplo 17.25, MXN, IVA 16 %.
- CEM-001: 9.75 × 17.25 = 168.1875 → 168.19 · ACE-001: 4.20 × 17.25 = 72.45

| Línea | Bruto | Tramo | Descuento | Neto |
| --- | --- | --- | --- | --- |
| 20 × CEM-001 a 168.19 | 3363.80 | 5% | 168.19 | 3195.61 |
| 50 × ACE-001 a 72.45 | 3622.50 | 7% | 253.58 | 3368.92 |

Subtotal neto 6564.53 · IVA 1050.32 · **total 7614.85** · en pantalla: `$7,614.85` y "Total (MXN)".

## Casos borde
- Paquete con `moneda: "EUR"` → el validador lo rechaza (no está en la tabla).
- Cambiar `region.moneda` y volver a sembrar con cotizaciones existentes → el seed se detiene con un mensaje claro.
- Cotización emitida en USD y luego se reinstala en otra moneda → imposible por RN-10.3; si una fila trae `moneda` distinta a la de la instancia, se muestra con la suya.
- Precio convertido que da 0.00 → el validador lo rechaza (RN-01.3 exige mayor que 0).

## Criterios de aceptación
- **CA-10.1** Dado el Ejemplo A-MX, cuando se calcula, entonces el IVA es 1050.32 y el total 7614.85.
- **CA-10.2** Dada la variante con tasa 17.25, cuando se siembra, entonces CEM-001 queda en 168.19 y sus tramos siguen en 5% y 8%.
- **CA-10.3** Dada una instancia en MXN, entonces la página pública y el PDF muestran "Total (MXN)", `$7,614.85` y "Precios en pesos mexicanos (MXN)."; ninguna pantalla dice "USD" ni "dólares".
- **CA-10.4** Dada una instancia en CRC, entonces 1246.67 se muestra `₡1.246,67`.
- **CA-10.5** Dado `impuesto_nombre = ISV`, entonces el prompt, la página y el PDF dicen ISV y nunca IVA.
- **CA-10.6** Dada `zona_horaria = America/Mexico_City` y las 23:30 del 31 de diciembre en México, entonces el folio usa el año que corre en México y una regla con `vigente_hasta` de ese día todavía aplica.
- **CA-10.7** Dada una base con cotizaciones en USD, cuando se intenta sembrar con `moneda: MXN`, entonces el seed falla sin modificar nada.
- **CA-10.8** Dada una instancia en MXN, cuando Paula dice el total en `pnpm chat`, entonces usa "pesos" y nunca "dólares".
- **CA-10.9** Las cotizaciones creadas antes de la migración tienen `moneda = USD` e `impuesto_nombre = IVA`.

## Fuera de alcance
Conversión en vivo, varias monedas en una instancia, monedas sin decimales, impuestos distintos por producto o exenciones, retenciones.

## Preguntas abiertas
Ninguna. P-10.1 resuelta por DEC-60: en todas las monedas y países, cada línea se presenta sin impuesto y el impuesto solo se suma en el total (RN-02.6 sin cambios).
