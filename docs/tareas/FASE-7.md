# FASE 7 — Segunda industria y demo en otra moneda

Meta: demostrar que una industria nueva sale con un paquete y un despliegue, sin tocar el núcleo salvo los módulos que encienda. La industria es la de Compucenter de México (DEC-58).

## T-7.1 Variante de construcción para México
- Specs: SPEC-10 RN-10.11; SPEC-08 RN-08.5
- Archivos: `verticales/construccion-mx/` (`vertical.json` con MXN, IVA 16 %, America/Mexico_City, tasa fija; `dominio.md` con vocabulario mexicano: "varilla", "block", "grava")
- Hecho cuando: CA-10.2 pasa, `pnpm vertical:validar construccion-mx` pasa y `pnpm chat` dice los totales en pesos (CA-10.8).

## T-7.2 Módulo de plazo de entrega
- Specs: SPEC-08 RN-08.22 (lo usa `compucenter-mx`, equipo importado). Compatibilidad vehicular (RN-08.19 a RN-08.21) queda para cuando haya un cliente de repuestos automotrices.
- Hecho cuando: CA-08.12 pasa.

## T-7.3 Paquete `compucenter-mx` (DEC-58)
- Specs: SPEC-08 (estructura, tabla de clientes), SPEC-09 (catálogo base de prueba), SPEC-10 (MXN, IVA 16 %)
- Archivos: `verticales/compucenter-mx/` a partir de `docs/datos/compucenter-catalogo-base.csv`: los 12 modelos con precios y existencias de prueba marcados como tales, atributos (marca, tipo, páginas por minuto, ciclo diario, conectividad), sinónimos, trato de tú profesional (DEC-61), `dominio.md` (recomendar por volumen diario y tipo de documento; escalar proyectos de digitalización o software) y `guion-ensayo.md` con al menos 8 conversaciones
- Hecho cuando: `pnpm vertical:validar compucenter-mx` pasa, la marca solo aparece en modelos confirmados o validados con el cliente, y el guion corre en `pnpm chat` sin montos inventados ni existencias reveladas.

## T-7.4 Despliegue de la segunda instancia
- Specs: DEC-51; T-4.3 como referencia
- Hecho cuando: hay otro servicio de Railway con su Supabase, `GET /health` responde, el micrófono funciona por HTTPS desde el celular y el panel muestra la marca del paquete.

## T-7.5 Ensayo de la segunda industria
- Specs: producto.md (métricas de éxito), `scripts/calidad-voz.ts`
- Hecho cuando: 3 conversaciones de voz con métricas comparables a construcción (DEC-47) y 9 de 10 cotizaciones de prueba cuadran con el cálculo manual.
