# FASE 4 — Página de cotización y publicación

Meta: la demo completa corre en una URL pública con HTTPS.

## T-4.1 Página pública `/c/:token`
- Specs: SPEC-05 RN-05.1 a RN-05.11, RN-05.13 a RN-05.16
- Hecho cuando: CA-05.1 (página), CA-05.2 a CA-05.5, CA-05.7 a CA-05.9 pasan.

## T-4.2 PDF de la cotización
- Specs: SPEC-05 RN-05.12
- Hecho cuando: CA-05.1 (PDF) y CA-05.6 pasan, sin navegador headless.

## T-4.3 Despliegue en Railway
- Specs: plan (hosting), DEC-03
- Hecho cuando: deploy automático desde `main`, variables cargadas, `GET /health` responde en la URL pública y el micrófono funciona por HTTPS desde un celular.

## T-4.4 Ensayo final de la demo
- Specs: SPEC-07 guion de demo (CA-07.10), producto.md (métricas de éxito)
- Hecho cuando: el guion de 6 pasos corre sin errores en producción y 9 de 10 cotizaciones de prueba cuadran con el cálculo manual.
