# Calidad de voz (T-2.6)

El servidor agrega una línea JSON por conversación a `docs/calidad-voz/metricas.jsonl`
(o a `VOICE_METRICS_FILE`): `sessionId`, `inicio`, `duracion_s`, `latencias_ms`. Sin audio ni datos personales.
Latencia = último audio del micrófono con voz (energía >= `umbral_voz`) -> primer audio de Paula del turno,
medido en el servidor. Solo cuenta si hubo transcripción del cliente; no cuentan el saludo, los avisos del
sistema, las respuestas a texto escrito ni el eco posterior al primer audio. No incluye la red ni el búfer de
reproducción del celular, y un ruido continuo sobre el umbral la hace parecer menor.

Las líneas registradas antes de este cambio (desde la transcripción) no son comparables: borra o renombra
`metricas.jsonl` antes de una ronda nueva.

Resumen: `pnpm calidad-voz` (metas: mediana < 1.5 s, duración < 3 min, 10 conversaciones).

## Resultados (llenar tras las 10 conversaciones)
| # | sesión | duración (s) | mediana latencia (ms) |
|---|---|---|---|
| 1 | 26aeb1ba | 101.3 | 1718 |
| 2 | 54820ed3 | 67.1 | 1900 |
| 3 | 415a32fc | 96.4 | 2366 |

Ronda del 2026-12-13: mediana de las 17 respuestas 2030 ms y mediana de duración 96.4 s. La latencia queda sobre la
meta y se midieron 3 conversaciones de 10; aceptado por ahora para la demo (DEC-47).

## Lista de verificación manual
- [ ] CA-03.3
- [ ] CA-03.11
- [x] CA-03.12: Paula siempre tuteó, confirmado por Dario (comentario del 2026-12-13 en PR #21)
- [ ] CA-04.9
