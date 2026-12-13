# FASE 1 — Paula por texto (dominio completo, sin voz)

Meta: con `pnpm chat`, Paula arma una cotización correcta que queda en Supabase.

## T-1.1 Esquema de base de datos
- Specs: SPEC-01 (datos), SPEC-02 (reglas_precio), SPEC-04 (cotizaciones), SPEC-06 (cambios de datos), SPEC-03 RN-03.19 (mensajes)
- Archivos: `packages/db/src/schema.ts`, `drizzle/`, `client.ts`
- Conexión: la app usa `DATABASE_URL` (pooler de transacciones, puerto 6543) con `prepare: false` en postgres-js; las migraciones usan `DATABASE_URL_DIRECT` (mismo host, puerto 5432, pooler de sesión).
- Hecho cuando: `pnpm db:migrate` crea todas las tablas en Supabase con `numeric(12,2)` en montos, SKU y folio únicos, y `movimientos_inventario.origen`.

## T-1.2 Datos semilla
- Specs: SPEC-03 RN-03.25 (sinónimos regionales), SPEC-01 (CA-01.8), SPEC-02 (tramos semilla), SPEC-06 (existencias semilla), SPEC-05 (contacto), DEC-09, DEC-10, DEC-30
- Archivos: `packages/db/seed/catalogo.csv`, `seed.ts`
- Hecho cuando: `pnpm db:seed` carga 30 productos en 5 categorías con sinónimos, tramos de CEM-001, ACE-001 y BLO-001, 25 disponibles, 3 en bajo, 2 agotados, y la tabla `configuracion` con todos los parámetros de las specs. Imágenes: genéricas por categoría.

## T-1.3 Motor de precios
- Specs: SPEC-02 completa
- Archivos: `packages/agent/src/pricing.ts`, `test/pricing.test.ts`
- Hecho cuando: CA-02.1 a CA-02.6 y CA-02.8 pasan como pruebas unitarias (Ejemplos A y B incluidos).

## T-1.4 Búsqueda de productos
- Specs: SPEC-01 RN-01.2, RN-01.6 a RN-01.9; SPEC-06 RN-06.2, RN-06.12
- Archivos: `packages/agent/src/tools/buscar-productos.ts` + pruebas
- Hecho cuando: CA-01.1 a CA-01.7 y CA-06.1, CA-06.2 pasan; la salida nunca incluye `existencia`.

## T-1.5 Tools de cotización
- Specs: SPEC-04 (contratos y validaciones), SPEC-02 RN-02.10, SPEC-06 RN-06.5 a RN-06.7
- Archivos: `packages/agent/src/tools/*.ts` + pruebas
- Hecho cuando: CA-02.7, CA-02.9, CA-04.2 a CA-04.6, CA-04.11, CA-06.3 a CA-06.6 pasan.

## T-1.6 Prompt y chat por texto
- Specs: SPEC-03 RN-03.1 a RN-03.3, RN-03.7, RN-03.14, RN-03.16, RN-03.23; SPEC-04 RN-04.2 a RN-04.7, RN-04.16, RN-04.17, RN-04.18; SPEC-06 RN-06.6 a RN-06.8, RN-06.11
- Archivos: `packages/agent/src/prompt.ts`, `text-agent.ts`, `scripts/chat.ts`
- Hecho cuando: en `pnpm chat` se completa el flujo principal de SPEC-04 con total 430.02 (CA-04.1), y se verifican a mano CA-02.7, CA-04.12, CA-04.13, CA-06.8, CA-06.10 y CA-03.12.
