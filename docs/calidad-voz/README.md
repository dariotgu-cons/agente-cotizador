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
| 1-10 | | | |

## Lista de verificación manual
- [ ] CA-03.3
- [ ] CA-03.11
- [ ] CA-03.12
- [ ] CA-04.9
