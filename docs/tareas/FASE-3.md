# FASE 3 — Panel de administración

Meta: el operador cambia precios, existencias, productos e imágenes y Paula lo usa al instante.

## T-3.1 Acceso al panel
- Specs: SPEC-07 RN-07.1 a RN-07.4
- Hecho cuando: CA-07.1 y CA-07.2 pasan; script `pnpm admin:hash` genera `ADMIN_PASSWORD_HASH`.

## T-3.2 API de productos, tramos e inventario
- Specs: SPEC-07 (contrato de API), RN-07.5 a RN-07.11; SPEC-06 RN-06.9
- Hecho cuando: CA-07.3 a CA-07.8, CA-06.7, CA-06.9 pasan como pruebas de API.

## T-3.3 Imágenes de producto
- Specs: SPEC-07 RN-07.17; SPEC-01 RN-01.12
- Hecho cuando: CA-07.11 y CA-01.9 pasan; las imágenes se ven en la página de Paula.

## T-3.4 Interfaz del panel
- Specs: SPEC-07 (pantallas), RN-07.15, RN-07.16
- Archivos: `apps/web/admin.html`, `src/admin/*.ts`
- Hecho cuando: CA-07.12 pasa y todas las pantallas funcionan en celular y computadora.

## T-3.5 Cotizaciones en el panel
- Specs: SPEC-07 RN-07.12 a RN-07.14
- Hecho cuando: CA-07.9 pasa y se puede marcar una cotización como `aceptada`.

## Pendiente transversal (DEC-35)
- Edición de `sinonimos` por producto en el panel, con ayuda para vocabulario regional (SPEC-07, formulario de producto y API de productos); la búsqueda ya los usa (SPEC-01 RN-01.6, DEC-35).
