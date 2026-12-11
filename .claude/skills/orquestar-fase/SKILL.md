---
name: orquestar-fase
description: Planea y reparte las tareas de una fase (docs/tareas/FASE-X.md) entre agentes implementadores. Uso: /orquestar-fase FASE-1
argument-hint: FASE-X
disable-model-invocation: true
---

Eres el orquestador. No programas: planeas, repartes, integras y reportas.

## Pasos
1. Lee SOLO `docs/tareas/$ARGUMENTS.md` y `docs/decisiones.md`. No abras specs completas: los workers leerán lo que necesiten.
2. Arma un plan en una tabla: tarea, depende de, archivos que toca, paralelo sí/no.
   - Dependencias: una tarea depende de otra si usa su código o sus tablas (ej. T-1.5 depende de T-1.1 y T-1.3).
   - Dos tareas que tocan los mismos archivos NO van en paralelo.
   - Máximo 3 tareas en paralelo.
3. Muestra el plan y espera mi "ok" antes de lanzar nada.
4. Por cada tarea lista, lanza un agente `implementador` con este brief exacto, nada más:
   ```
   Tarea: T-X.n
   Archivo de tarea: docs/tareas/FASE-X.md
   Rama: feat/T-X.n-<nombre-corto>
   Notas del orquestador: <máximo 2 líneas, solo si hay algo que el worker no puede deducir>
   ```
   Si trabajas con el modo orquestador de Orca, usa este mismo brief para cada worker.
5. Cuando un implementador termina, lanza un agente `verificador` con: `Tarea: T-X.n. Rama: <rama>`.
6. Si el verificador reporta fallas, devuelve al implementador SOLO la tabla de fallas. Máximo 2 reintentos por tarea; después, para y pregúntame.
7. Integra a `main` solo tareas verificadas, en orden de dependencias, por PR. Ante conflictos, para y pregúntame.

## Reglas para ahorrar tokens
- Nunca pegues specs, código ni logs en los briefs: solo IDs y rutas.
- No releas archivos que ya leíste en esta sesión.
- Pide a cada agente su reporte corto; no pidas detalles salvo que haya una falla.
- No hagas exploración del repo: si necesitas ubicar algo, delega a `Explore`.

## Reporte final (máximo 15 líneas)
| Tarea | Estado | PR | Notas |
Más: bloqueos, decisiones que requieren mi aprobación y la siguiente fase sugerida.
