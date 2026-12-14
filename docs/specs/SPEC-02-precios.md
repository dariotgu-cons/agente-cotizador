# SPEC-02 Reglas de precio

Estado: APROBADA (2026-12-10)

## Objetivo
Definir cómo el servidor calcula cada línea, los descuentos, el IVA y el total. Paula nunca hace estas cuentas (DEC-04): solo lee lo que devuelve el cálculo.

## Reglas de negocio
- **RN-02.1** El precio unitario de una línea es el `precio_base` vigente al momento de agregarla, y queda congelado en `cotizacion_items`.
- **RN-02.2** Descuento por volumen: un producto puede tener tramos (`reglas_precio` tipo `volumen`). Se aplica solo el tramo con la mayor `cantidad_min` que sea menor o igual a la cantidad. Los tramos no se acumulan. Es el único descuento que existe (DEC-14).
- **RN-02.3** Una regla solo aplica si está activa y la fecha de hoy en la `zona_horaria` de la instancia (America/El_Salvador en construcción, SPEC-10 RN-10.7) cae entre `vigente_desde` y `vigente_hasta`. Fecha vacía = sin límite.
- **RN-02.4** El IVA (`iva_pct`) se calcula sobre el subtotal neto (después de descuentos por volumen).
- **RN-02.5** Redondeo a 2 decimales, mitad hacia arriba, en dos puntos: el descuento de cada línea y el IVA. El total no se redondea aparte: es la suma de montos ya redondeados.
- **RN-02.6** Los precios del catálogo no incluyen IVA. Al decir un precio unitario, Paula agrega "más IVA". Al decir el total, dice "IVA incluido".
- **RN-02.7** Cada cambio en la cotización (agregar, cambiar cantidad, quitar) recalcula todo desde cero con una función pura `calcularCotizacion(items, reglas, config, fecha)`.
- **RN-02.8** Paula no negocia ni inventa descuentos. Si el cliente pide un descuento adicional, le ofrece pasar el caso a un asesor (`escalar_a_humano`).
- **RN-02.9** La cotización emitida mantiene sus precios durante `vigencia_dias`, aunque el catálogo cambie después. Pasado ese plazo la cotización queda `vencida`, también si estaba `aceptada` (DEC-50).
- **RN-02.10** Nunca existe una cotización sin líneas. El borrador se crea solo cuando `agregar_item` agrega el primer producto válido; si el cliente quita todas las líneas, el borrador se descarta. `finalizar_cotizacion` rechaza una cotización sin líneas.

## Fórmulas
- `bruto_linea = cantidad × precio_unitario`
- `desc_linea = redondear(bruto_linea × pct_tramo)`
- `neto_linea = bruto_linea − desc_linea`
- `subtotal_neto = Σ neto_linea`
- `iva = redondear(subtotal_neto × iva_pct)`
- `total = subtotal_neto + iva`

## Parámetros
| Nombre | Valor por defecto | Dónde vive |
| --- | --- | --- |
| `iva_pct` | 0.13 | tabla `configuracion` |
| `vigencia_dias` | 15 | tabla `configuracion` |
| Tramos de volumen | por producto | tabla `reglas_precio` |

Tramos semilla (para pruebas y demo):
| SKU | Producto | Precio base | Tramos |
| --- | --- | --- | --- |
| CEM-001 | Cemento gris 42.5 kg (saco) | 9.75 | ≥ 20: 5% · ≥ 100: 8% |
| ACE-001 | Varilla corrugada 3/8" × 6 m (unidad) | 4.20 | ≥ 20: 3% · ≥ 50: 7% |
| BLO-001 | Bloque de concreto 15 cm (unidad) | 0.85 | ≥ 500: 6% · ≥ 1000: 10% |

## Ejemplos resueltos (son la referencia de las pruebas)
**Ejemplo A**
| Línea | Bruto | Tramo | Descuento | Neto |
| --- | --- | --- | --- | --- |
| 20 × CEM-001 a 9.75 | 195.00 | 5% | 9.75 | 185.25 |
| 50 × ACE-001 a 4.20 | 210.00 | 7% | 14.70 | 195.30 |

Subtotal neto 380.55 · IVA 49.47 · **total 430.02**

**Ejemplo B, monto alto**
| Línea | Bruto | Tramo | Descuento | Neto |
| --- | --- | --- | --- | --- |
| 1200 × BLO-001 a 0.85 | 1020.00 | 10% | 102.00 | 918.00 |
| 20 × CEM-001 a 9.75 | 195.00 | 5% | 9.75 | 185.25 |

Subtotal neto 1103.25 · IVA 143.42 · **total 1246.67**

## Casos borde
- Cantidad justo en el límite de un tramo (20 sacos) → aplica ese tramo.
- Cantidad un paso abajo (19 sacos) → aplica el tramo anterior o ninguno.
- Regla vencida o con `vigente_desde` futuro → se ignora.
- El cliente quita la última línea de un borrador → el borrador se descarta (RN-02.10).
- Cambio de precio en el panel con una cotización en borrador → las líneas ya agregadas mantienen su precio (RN-02.1); las nuevas usan el nuevo.

## Criterios de aceptación
- **CA-02.1** Dado el Ejemplo A, cuando se calcula, entonces el IVA es 49.47 y el total 430.02.
- **CA-02.2** Dado el Ejemplo B, cuando se calcula, entonces el IVA es 143.42 y el total 1246.67, sin ningún descuento adicional al de volumen.
- **CA-02.3** Dados 19 sacos de CEM-001, entonces la línea no tiene descuento; dados 20, tiene 5%; dados 100, tiene 8% (no 13%).
- **CA-02.4** Dada una regla con `vigente_hasta` de ayer, entonces no se aplica.
- **CA-02.5** Dado un monto de 0.125 a redondear, entonces queda en 0.13.
- **CA-02.6** Dado un cambio de precio de CEM-001 después de agregarlo, entonces la línea existente conserva 9.75.
- **CA-02.7** Dado que el cliente pide "hazme un descuento", entonces Paula no cambia montos y ofrece pasar con un asesor.
- **CA-02.8** Todos los montos se guardan como `numeric(12,2)` y los cálculos no usan aritmética de punto flotante.
- **CA-02.9** Dada una conversación en la que el cliente aún no pide ningún producto, entonces no existe ninguna fila en `cotizaciones`; dado que quita la única línea, entonces el borrador queda descartado.

## Fuera de alcance
Descuento global por monto, precios por cliente (SPEC-08 P-08.1), cupones, recargos, envío, varias monedas en una misma instancia (cada instancia tiene una sola, SPEC-10, DEC-56), exenciones de IVA.

## Preguntas abiertas
Ninguna.
