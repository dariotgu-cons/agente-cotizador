# FASE 7 — Segunda industria y demo en otra moneda

Meta: demostrar que una industria nueva sale con un paquete y un despliegue, sin tocar el núcleo salvo los módulos que encienda. La industria es la de Compucenter de México (DEC-58).

Orden: primero los pendientes de FASE-6 (T-7.6, T-7.7, T-7.8, en paralelo porque no comparten archivos); luego T-7.1 a T-7.5. T-7.3 depende de T-7.6.

## T-7.6 Límites de sesión desde el paquete (pendiente de FASE-6)
- Origen: ensayo T-6.8 (`docs/ensayo/T-6.8.md`, incidencias). El seed deja `sesiones_por_ip_hora` en 5 y `sesiones_simultaneas` en 3; producción usa 60 y 20, y con 5 el ensayo se bloqueó a mitad de las pruebas.
- Specs: SPEC-03 (límites de sesión); SPEC-08 RN-08.6 a RN-08.8 (configuración que siembra el paquete)
- Archivos: `packages/vertical/src/schema.ts` (claves opcionales de límites en `vertical.json`), `verticales/_plantilla/` y su `LEEME.md`, `verticales/construccion/vertical.json`, `packages/db/seed/data.ts`
- Hecho cuando: el paquete puede fijar ambos límites, el seed usa 60 y 20 si el paquete no los declara, y hay pruebas para los dos casos.

## T-7.7 Vitest estable en Windows (pendiente de FASE-6)
- Origen: en FASE-6 `pnpm test` falló varias veces con "Channel closed" o `ERR_DLOPEN_FAILED` (memoria virtual agotada) y solo pasó con `--maxWorkers=2`.
- Archivos: configuración de Vitest de la raíz o de cada paquete
- Hecho cuando: `pnpm test`, sin opciones, corre la suite completa en verde dos veces seguidas en Windows y el límite de workers queda documentado en la configuración.

## T-7.8 Lint real (pendiente de FASE-6)
- Origen: `pnpm lint` es `echo "lint: pendiente"`, así que ningún verificador pudo revisar el lint en FASE-6.
- Archivos: `package.json` (script `lint`), configuración del linter en la raíz
- Notas: es una dependencia nueva; justificarla en el PR (CLAUDE.md). Propuesta: ESLint con `typescript-eslint` en configuración plana, reglas recomendadas, sin reglas de estilo que choquen con el código actual.
- Hecho cuando: `pnpm lint` revisa `apps`, `packages` y `scripts`, termina en verde sobre `main` y falla ante un error de prueba introducido a propósito.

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
- Hecho cuando: `pnpm vertical:validar compucenter-mx` pasa, la marca solo aparece en modelos confirmados o validados con el cliente, y el guion corre en `pnpm chat` sin montos inventados ni existencias reveladas. Incluye la verificación manual pendiente de FASE-6: en `/admin`, editar y guardar los atributos y los códigos alternos de un producto (SPEC-08 RN-08.16).

## T-7.4 Despliegue de la segunda instancia
- Specs: DEC-51; T-4.3 como referencia
- Hecho cuando: hay otro servicio de Railway con su Supabase, `GET /health` responde, el micrófono funciona por HTTPS desde el celular y el panel muestra la marca del paquete.

## T-7.5 Ensayo de la segunda industria
- Specs: producto.md (métricas de éxito), `scripts/calidad-voz.ts`
- Hecho cuando: 3 conversaciones de voz con métricas comparables a construcción (DEC-47) y 9 de 10 cotizaciones de prueba cuadran con el cálculo manual.

## T-7.9 Venta consultiva y comparación (DEC-63)
- Specs: SPEC-04 RN-04.22, CA-04.22; SPEC-08 RN-08.23, CA-08.13
- Archivos: `packages/vertical/src/schema.ts`, `packages/agent/src/prompt.ts` (y quien le pasa la configuración), `verticales/compucenter-mx/` (`vertical.json`, `dominio.md`, `guion-ensayo.md`), `verticales/_plantilla/`
- Hecho cuando: CA-04.22 y CA-08.13 pasan y construcción no cambia de comportamiento.

## T-7.10 Correo por voz (DEC-64)
- Specs: SPEC-03 RN-03.15, RN-03.16, CA-03.13, CA-03.18; SPEC-04 (tool `pedir_correo`)
- Archivos: tool `pedir_correo` en `packages/agent`, puente de voz en `apps/server/src/voice/`, interfaz en `apps/web/`, `packages/agent/src/prompt.ts`
- Hecho cuando: CA-03.13 pasa en ambos casos y CA-03.18 sigue en verde. Depende de T-7.9 (comparten `prompt.ts`).
