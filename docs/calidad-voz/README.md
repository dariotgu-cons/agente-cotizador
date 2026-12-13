# Calidad de voz (T-2.6)

El servidor agrega una línea JSON por conversación a `docs/calidad-voz/metricas.jsonl`
(o a `VOICE_METRICS_FILE`): `sessionId`, `inicio`, `duracion_s`, `latencias_ms`. Sin audio ni datos personales.
Latencia = última transcripción de entrada del cliente -> primer audio de Paula del turno (aproximación al fin del habla).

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
