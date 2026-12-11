---
name: verificar-ca
description: Verifica los criterios de aceptación (CA) de una tarea en su rama y devuelve una tabla pasa/falla, sin logs largos.
user-invocable: false
---

## Pasos
1. Cambia a la rama indicada.
2. Lee el bloque de la tarea y extrae sus CA. Lee solo esos CA en las specs (grep por ID).
3. Para cada CA automatizable, ubica su prueba y córrela (`pnpm test -- <archivo>`). Si no existe prueba para un CA automatizable, márcalo como falla "sin prueba".
4. Corre `pnpm typecheck` y `pnpm lint` una vez.
5. Revisa el diff contra las reglas duras de CLAUDE.md (precios del modelo, dinero en flotante, `existencia` hacia el modelo, llaves en el navegador, Zod en entradas).
6. No modifiques código. Solo verificas.

## Reporte (máximo 12 líneas)
| CA | Resultado | Causa en 1 línea si falla |
Más: typecheck, lint, reglas duras (ok / cuál se rompe) y CA manuales pendientes.
