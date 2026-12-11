---
name: implementar-tarea
description: Receta para implementar una tarea T-X.n de docs/tareas con pruebas primero, dentro del alcance exacto de sus specs.
user-invocable: false
---

## Pasos
1. Lee el bloque de tu tarea en el archivo de fase indicado. Ignora las demás tareas.
2. Lee SOLO las reglas y criterios citados (busca por ID con grep, ej. `grep -n "RN-02.5\|CA-02.1" docs/specs/*.md`). Lee una spec completa solo si la tarea cita la spec entera.
3. Crea la rama indicada desde `main`.
4. Escribe primero las pruebas de los CA automatizables de la tarea. Deben fallar.
5. Implementa lo mínimo para que pasen. Respeta las reglas duras de CLAUDE.md.
6. Corre solo las pruebas afectadas (`pnpm test -- <archivo>`) y `pnpm typecheck`. No corras la suite completa salvo al final, una vez.
7. Commit con mensaje `T-X.n: <resumen>` y los IDs (RN, CA) que cubre. Abre el PR.

## Límites
- Nada fuera de la tarea. Si ves algo necesario fuera de alcance, anótalo en el reporte.
- Si una regla es ambigua o choca con otra, NO adivines: detente y repórtalo como bloqueo.
- Sin dependencias nuevas salvo que la tarea lo exija; justifícalas en el PR.
- No pegues logs largos en el reporte; resume la causa en una línea.

## Reporte (máximo 10 líneas)
```
Tarea: T-X.n | Estado: lista / bloqueada
Rama y PR: ...
CA cubiertos por pruebas: CA-..., CA-...
CA de verificación manual: CA-... (cómo probarlos en 1 línea)
Archivos principales: ...
Notas o bloqueos: ...
```
