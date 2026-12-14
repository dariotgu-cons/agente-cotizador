# FASE 6 — Plataforma: núcleo + paquete de industria

Meta: el mismo código corre cualquier paquete de `verticales/`, con su moneda y su marca, y construcción se comporta igual que hoy.

Orden: T-6.1 → T-6.2 → (T-6.3, T-6.4, T-6.6 en paralelo) → T-6.5 → T-6.7 → T-6.8. T-6.3 y T-6.4 tocan `packages/agent/src/prompt.ts`: si van en paralelo, T-6.4 se integra después de T-6.3.

## T-6.1 Cargador y validador de paquetes
- Specs: SPEC-08 RN-08.1 a RN-08.5; SPEC-10 RN-10.2 (tabla de monedas para validar)
- Archivos: `packages/vertical` (nuevo), `verticales/_plantilla/`, script `pnpm vertical:validar`, `VERTICAL` en `apps/server/src/config.ts` y `.env.example`
- Hecho cuando: CA-08.2 pasa y existe la plantilla comentada.

## T-6.2 Paquete de construcción y seed desde el paquete
- Specs: SPEC-08 RN-08.6 a RN-08.8
- Archivos: `verticales/construccion/`, `packages/db/seed/data.ts`, `packages/db/seed/seed.ts`
- Hecho cuando: CA-08.1, CA-08.3 y CA-08.4 pasan; CA-01.8 sigue en verde.

## T-6.3 Prompt en capas y trato profesional de tú
- Specs: SPEC-08 RN-08.9 a RN-08.11; DEC-61
- Archivos: `packages/agent/src/prompt.ts`, `verticales/construccion/dominio.md`, `apps/server/src/voice/live-runtime.ts`, `packages/agent/src/text-agent.ts`
- Hecho cuando: CA-08.5 y CA-08.6 pasan y `packages/agent/test/prompt.test.ts` sigue en verde con construcción.

## T-6.4 Moneda, impuesto y zona horaria
- Specs: SPEC-10 completa
- Archivos: `packages/agent/src/monedas.ts` (nuevo), migración Drizzle (`cotizaciones.moneda`, `cotizaciones.impuesto_nombre`), formateadores de `apps/server/src/cotizacion/vista.ts`, `apps/web/src/ui/model.ts` y `apps/web/src/admin/model.ts`, textos de `pagina.ts` y `pdf.ts`, y toda referencia a `America/El_Salvador`
- Hecho cuando: CA-10.1 a CA-10.9 pasan y no queda `"USD"`, `$` fijo ni `America/El_Salvador` fuera de `monedas.ts`, el paquete de construcción y las pruebas.

## T-6.5 Marca e interfaz desde la configuración
- Specs: SPEC-08 RN-08.12
- Archivos: `apps/web/index.html`, `apps/web/admin.html`, `apps/server/src/routes/web.ts`, `apps/server/src/voice/protocol.ts`, `apps/server/src/routes/admin/productos.ts`
- Hecho cuando: CA-08.7 pasa.

## T-6.6 Interfaz de proveedor de voz
- Specs: SPEC-08 RN-08.13; DEC-54
- Archivos: `apps/server/src/voice/provider.ts` (nuevo), `gemini-live.ts`, `live-runtime.ts`
- Hecho cuando: CA-08.8 pasa; refactor sin cambio de comportamiento.

## T-6.7 Atributos y códigos alternos
- Specs: SPEC-08 RN-08.14 a RN-08.18
- Archivos: `packages/db/src/schema.ts` + migración (`atributos`, `codigos`), `packages/agent/src/tools/buscar-productos.ts`, formulario de producto del panel
- Hecho cuando: CA-08.9 y CA-08.10 pasan y la búsqueda de construcción da los mismos resultados (CA-01.1 a CA-01.6).

## T-6.8 Regresión de construcción
- Specs: SPEC-07 guion de demo (CA-07.10); `docs/ensayo/T-4.4.md`
- Hecho cuando: el guion de 6 pasos corre sin errores con `VERTICAL=construccion` en producción y las 10 cotizaciones de prueba cuadran.
