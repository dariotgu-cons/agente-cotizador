# FASE 7 — Segunda industria y demo en otra moneda

Meta: demostrar que una industria nueva sale con un paquete y un despliegue, sin tocar el núcleo salvo los módulos que encienda. La industria la fija P-08.2 (DEC-57).

## T-7.1 Variante de construcción para México
- Specs: SPEC-10 RN-10.11; SPEC-08 RN-08.5
- Archivos: `verticales/construccion-mx/` (`vertical.json` con MXN, IVA 16 %, America/Mexico_City, tasa fija; `dominio.md` con vocabulario mexicano: "varilla", "block", "grava")
- Hecho cuando: CA-10.2 pasa, `pnpm vertical:validar construccion-mx` pasa y `pnpm chat` dice los totales en pesos (CA-10.8).

## T-7.2 Módulos que pida la industria elegida
- Specs: SPEC-08 RN-08.19 a RN-08.21 (compatibilidad vehicular) y/o RN-08.22 (plazo de entrega), solo los que use el paquete
- Hecho cuando: CA-08.11 y/o CA-08.12 pasan.

## T-7.3 Paquete de la industria elegida
- Specs: SPEC-08 (estructura y reglas), guía por industria
- Archivos: `verticales/<id>/` con 30 a 50 productos, sinónimos regionales, atributos, `dominio.md` con sus reglas de seguridad y `guion-ensayo.md` con al menos 8 conversaciones
- Hecho cuando: `pnpm vertical:validar <id>` pasa y el guion corre en `pnpm chat` sin montos inventados ni existencias reveladas.

## T-7.4 Despliegue de la segunda instancia
- Specs: DEC-51; T-4.3 como referencia
- Hecho cuando: hay otro servicio de Railway con su Supabase, `GET /health` responde, el micrófono funciona por HTTPS desde el celular y el panel muestra la marca del paquete.

## T-7.5 Ensayo de la segunda industria
- Specs: producto.md (métricas de éxito), `scripts/calidad-voz.ts`
- Hecho cuando: 3 conversaciones de voz con métricas comparables a construcción (DEC-47) y 9 de 10 cotizaciones de prueba cuadran con el cálculo manual.
