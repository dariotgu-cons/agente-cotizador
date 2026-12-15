# FASE 8 — Listo para el cliente piloto

Meta: un cliente real carga su catálogo, mantiene existencias desde su sistema y se lleva las cotizaciones (DEC-55).

## T-8.1 Importar catálogo desde el panel
- Specs: SPEC-09 RN-09.1 a RN-09.6
- Hecho cuando: CA-09.1 a CA-09.3 pasan.

## T-8.2 API de inventario
- Specs: SPEC-09 RN-09.7 a RN-09.11
- Archivos: `apps/server/src/routes/integracion/` (nuevo), `INTEGRACION_TOKEN_HASH` en `config.ts` y `.env.example`
- Hecho cuando: CA-09.4 a CA-09.7 pasan.

## T-8.3 Exportar cotizaciones
- Specs: SPEC-09 RN-09.12, RN-09.13
- Hecho cuando: CA-09.8 pasa y el CSV abre bien en Excel (UTF-8 con BOM).

## T-8.4 Guía de operación de una instancia
- Archivos: `docs/operacion.md` (nuevo)
- Contenido: levantar una instancia nueva paso a paso (paquete, Supabase, Railway, variables, migrar, sembrar, ensayar), respaldos de Supabase, costo por minuto de voz, aviso de privacidad y consentimiento de grabación.
- Hecho cuando: Dario levanta una instancia siguiendo solo la guía.

## Pendientes heredados de T-7.3
- `plazo_entrega_dias` (RN-08.22): el seed ya guarda el valor declarado por el paquete; falta incluirlo en la importación CSV (T-8.1) y editarlo en el panel.

## Riesgos anotados (no se construyen sin decisión)
- DEC-12 (una sola contraseña en el panel): un piloto puede pedir varios usuarios.
- P-08.1 listas de precio por cliente; P-09.1 Excel nativo.
