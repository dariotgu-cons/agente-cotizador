# Producto: Paula, agente cotizadora por voz

## Visión
Paula, una asistente que atiende por voz, en tiempo real y en español, a un cliente que entra a una página web, entiende qué necesita, arma la cotización con precios reales del catálogo y la entrega como enlace al final de la llamada.

## Usuario
- **Cliente final:** persona o pequeña empresa que quiere saber cuánto le cuesta un pedido sin esperar a un vendedor.
- **Dueño del negocio (operador):** entra al panel de administración para actualizar inventario y precios, agregar productos y revisar las cotizaciones generadas.

## Propuesta de valor de la demo
En menos de 3 minutos, hablando, el cliente obtiene una cotización correcta (precios, descuentos, IVA y total) que puede abrir, imprimir o descargar. En la misma demo, el dueño cambia un precio o una existencia en el panel y Paula lo usa en la siguiente cotización.

## Alcance
| ID | Funcionalidad | Spec |
| --- | --- | --- |
| F-01 | Catálogo de productos consultable por el agente | SPEC-01 |
| F-02 | Reglas de precio: descuentos por volumen, IVA, redondeo | SPEC-02 |
| F-03 | Conversación por voz en la página (Gemini Live) | SPEC-03 |
| F-04 | Armado de la cotización con tools y panel en vivo | SPEC-04 |
| F-05 | Página pública de la cotización (ver, imprimir, PDF) | SPEC-05 |
| F-06 | Inventario: existencias por producto, consultadas por Paula al cotizar | SPEC-06 |
| F-07 | Panel de administración: inventario, precios, alta y edición de productos, lista de cotizaciones | SPEC-07 |
| F-08 | Paquetes de industria: marca, agente, catálogo y prompt de dominio por rubro, sin cambiar el núcleo | SPEC-08 |
| F-09 | Importación de catálogo, API de inventario y exportación de cotizaciones para un cliente piloto | SPEC-09 |
| F-10 | Moneda, impuesto y zona horaria configurables por instancia | SPEC-10 |

## Escalamiento a otras industrias (DEC-51 a DEC-57)
Construcción es el primer paquete. La misma base se despliega como una instancia por industria o cliente (equipo médico, repuestos automotrices, repuestos industriales, distribuidora B2B), cada una con su paquete en `verticales/<id>/`, su moneda y su marca. Lanzar una industria nueva = completar la plantilla del paquete, validarlo, crear Supabase + Railway, sembrar y ensayar.

## Fuera de alcance
Video, cámara, análisis de imagen, WhatsApp u otros canales, pagos en línea, reservas o descuento automático de inventario al cotizar, inicio de sesión de clientes, varios usuarios o roles en el panel, varios idiomas.

## Métricas de éxito de la demo
- Un cambio hecho en el panel se refleja en la siguiente respuesta de Paula, sin reiniciar nada.
- 9 de cada 10 cotizaciones de prueba con totales idénticos al cálculo manual.
- Primera respuesta de voz del agente en menos de 1.5 s desde que el cliente deja de hablar.
- Una cotización de 3 productos se completa en menos de 3 minutos.

## Restricciones
- El modelo nunca calcula ni inventa precios (regla de oro).
- Paquete de construcción: moneda USD, IVA 13%, zona horaria America/El_Salvador. Otras instancias usan la moneda, el impuesto y la zona de su paquete (SPEC-10).
- Costo operativo de la demo: menos de USD 10 al mes.
- Diseño mobile-first: la página de Paula y la página de la cotización se diseñan primero para celular (desde 360 px) y se adaptan a computadora. El panel es responsivo (DEC-22).
- Cada producto se muestra con su imagen en la página de Paula, la cotización y el panel (DEC-21). Esto no es análisis de imagen: solo se muestran fotos del catálogo.
