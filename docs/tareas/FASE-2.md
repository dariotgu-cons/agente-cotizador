# FASE 2 — Voz web

Meta: desde el celular, el cliente cotiza hablando con Paula y ve la cotización en vivo.

Estado: CERRADA (2026-12-13, DEC-47), con los pendientes del final de este archivo.

## T-2.1 Sesión y WebSocket
- Specs: SPEC-03 RN-03.13; plan (protocolo `/ws`)
- Archivos: `apps/server/src/routes/session.ts`, `voice/ws-handler.ts`
- Hecho cuando: `POST /session` entrega token corto; `/ws` rechaza sin token; CA-03.7 pasa.

## T-2.2 Puente con Gemini Live
- Specs: SPEC-03 RN-03.5, RN-03.8, RN-03.11, RN-03.12, RN-03.18, RN-03.19, RN-03.23; SPEC-04 RN-04.15
- Archivos: `apps/server/src/voice/gemini-live.ts`
- Hecho cuando: misma lógica de tools que T-1.6; reanudación de sesión y compresión de contexto activas; eventos `productos_sugeridos`, `cotizacion_actualizada`, `pedir_correo`, `cotizacion_finalizada` salen del servidor; CA-03.6, CA-03.10 pasan.

## T-2.3 Audio en el navegador
- Specs: SPEC-03 RN-03.8, RN-03.17, RN-03.20, RN-03.21, RN-03.22
- Archivos: `apps/web/public/pcm-worklet.js`, `src/audio/capture.ts`, `player.ts`, `src/ws.ts`
- Hecho cuando: captura a PCM 16 kHz, reproduce 24 kHz y corta en menos de 300 ms al recibir `interrupted` (CA-03.2), en Chrome Android y Safari iOS, con el micrófono activo por defecto y silenciable (CA-03.14, DEC-43) y tonos de estado (CA-03.15).

## T-2.4 Interfaz de Paula
- Specs: SPEC-03 (estados visibles, RN-03.4, RN-03.15, RN-03.24, RN-03.26); SPEC-04 RN-04.9 a RN-04.14, RN-04.18, RN-04.19; DEC-22, DEC-37, DEC-38, DEC-43
- Archivos: `apps/web/index.html`, `src/ui/*.ts`, `styles.css`
- Hecho cuando: CA-03.1, CA-03.13, CA-03.16, CA-03.17, CA-03.18, CA-03.19, CA-04.7, CA-04.8, CA-04.10, CA-04.14, CA-04.15 pasan en un celular de 360 px.

## T-2.5 Silencios, límites y escalamiento
- Specs: SPEC-03 RN-03.11, RN-03.12, RN-03.16
- Hecho cuando: CA-03.4, CA-03.5, CA-03.8, CA-03.9 pasan.

## T-2.6 Prueba de calidad de voz
- Specs: producto.md (métricas), SPEC-03 CA-03.3, CA-03.11, CA-03.12; SPEC-04 CA-04.9
- Hecho cuando: 10 conversaciones de prueba registradas con mediana de latencia < 1.5 s y duración < 3 min; resultados anotados en el PR.
- Cierre (DEC-47): se acepta por ahora, para la demo, una mediana de ~2.0 s con 3 conversaciones; la meta de < 1.5 s con 10 conversaciones no se cumplió (`docs/calidad-voz/README.md`).

## T-2.7 Cerrar la sesión al finalizar la cotización
- Specs: SPEC-03 RN-03.6
- Archivos: `apps/server/src/voice/gemini-live.ts`, `apps/web/src/ws.ts`, `src/main.ts`
- Hecho cuando: tras `finalizar_cotizacion` la sesión se cierra sola, solo después de que Paula termine de despedirse (el audio no se corta) y con el enlace de la cotización en pantalla.

## T-2.8 Iniciar otra conversación sin recargar
- Specs: SPEC-03 RN-03.4, RN-03.6
- Archivos: `apps/web/index.html`, `src/main.ts`
- Hecho cuando: al cerrarse la sesión aparece "Iniciar otra conversación", que abre una sesión nueva sin recargar y con la pantalla limpia; el enlace de la cotización finalizada sigue visible hasta pulsarlo.

## T-2.9 Menos repetición al agregar productos
- Specs: SPEC-04 RN-04.2, RN-04.3, RN-04.17, RN-04.18; SPEC-01 (flujo principal); DEC-37, DEC-44
- Archivos: `packages/agent/src/prompt.ts`
- Hecho cuando: un producto definido con cantidad se agrega sin pedir confirmación, Paula lo reconoce en una frase sin repetir la lista, y la lista se lee solo en la confirmación final (CA-04.13, CA-04.18).

## T-2.10 El saludo no se corta ni se repite
- Specs: SPEC-03 RN-03.5, RN-03.8, RN-03.21; DEC-45
- Archivos: `apps/server/src/voice/gemini-live.ts`
- Hecho cuando: el micrófono no llega a Gemini hasta que el saludo termina de sonar y después la interrupción funciona como antes (CA-03.20, CA-03.2).

## T-2.11 Sin montos por producto ni confirmaciones de más
- Specs: SPEC-04 RN-04.2, RN-04.3, RN-04.7, RN-04.17, RN-04.18, RN-04.18a; DEC-46
- Archivos: `packages/agent/src/prompt.ts`
- Hecho cuando: Paula no dice montos por producto salvo que se los pidan; la revisión final es única, con todas las líneas y el total; tras un cambio dice solo lo cambiado y el total; al finalizar solo menciona el enlace y se despide; un producto exacto con cantidad se agrega sin confirmar (CA-04.13, CA-04.14, CA-04.19, CA-04.20, CA-04.21).

## Pendientes al cierre (DEC-47)
- Latencia: la mediana (~2.0 s) sigue sobre la meta de < 1.5 s de CA-03.11 y con la versión final solo se midieron 3 conversaciones de 10.
- Verificaciones manuales sin resultado registrado:
  - CA-03.3.
  - CA-04.9: falló en la segunda ronda (PR #21); tras la corrección (PR #45) no hay nueva verificación registrada.
  - CA-03.2 en Chrome Android y Safari iOS, y CA-03.20 (saludo completo y una sola vez).
  - CA de T-2.4 en un celular de 360 px.
  - CA-04.13, CA-04.14 y CA-04.18 a CA-04.21 con Paula por voz (T-2.9, T-2.11).
- Correo: Paula pidió el correo después de finalizar la cotización; no se ha confirmado si se guarda.
