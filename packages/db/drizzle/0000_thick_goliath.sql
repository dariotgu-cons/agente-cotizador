CREATE TYPE "public"."estado_cotizacion" AS ENUM('borrador', 'enviada', 'aceptada', 'vencida');--> statement-breakpoint
CREATE TYPE "public"."origen_movimiento" AS ENUM('panel', 'integracion');--> statement-breakpoint
CREATE TYPE "public"."rol_mensaje" AS ENUM('cliente', 'paula', 'tool');--> statement-breakpoint
CREATE TYPE "public"."tipo_regla" AS ENUM('volumen');--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"empresa" text,
	"correo" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuracion" (
	"clave" text PRIMARY KEY NOT NULL,
	"valor" text NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid,
	"ip" text,
	"escalada" boolean DEFAULT false NOT NULL,
	"motivo_escalamiento" text,
	"iniciada_en" timestamp with time zone DEFAULT now() NOT NULL,
	"cerrada_en" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cotizacion_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cotizacion_id" uuid NOT NULL,
	"producto_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"nombre" text NOT NULL,
	"unidad" text NOT NULL,
	"cantidad" numeric(12, 2) NOT NULL,
	"precio_unitario" numeric(12, 2) NOT NULL,
	"bruto_linea" numeric(12, 2) NOT NULL,
	"pct_descuento" numeric(5, 4) DEFAULT '0' NOT NULL,
	"descuento_linea" numeric(12, 2) DEFAULT '0' NOT NULL,
	"neto_linea" numeric(12, 2) NOT NULL,
	"sujeto_disponibilidad" boolean DEFAULT false NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cotizaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversacion_id" uuid NOT NULL,
	"cliente_id" uuid,
	"folio" text,
	"token_publico" text,
	"estado" "estado_cotizacion" DEFAULT 'borrador' NOT NULL,
	"subtotal_neto" numeric(12, 2) DEFAULT '0' NOT NULL,
	"iva" numeric(12, 2) DEFAULT '0' NOT NULL,
	"total" numeric(12, 2) DEFAULT '0' NOT NULL,
	"iva_pct" numeric(5, 4),
	"vigente_hasta" date,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"finalizada_en" timestamp with time zone,
	CONSTRAINT "cotizaciones_conversacion_id_unique" UNIQUE("conversacion_id"),
	CONSTRAINT "cotizaciones_folio_unique" UNIQUE("folio"),
	CONSTRAINT "cotizaciones_token_publico_unique" UNIQUE("token_publico")
);
--> statement-breakpoint
CREATE TABLE "folio_contadores" (
	"anio" integer PRIMARY KEY NOT NULL,
	"ultimo" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mensajes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversacion_id" uuid NOT NULL,
	"rol" "rol_mensaje" NOT NULL,
	"contenido" text,
	"tool" text,
	"datos" jsonb,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movimientos_inventario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"producto_id" uuid NOT NULL,
	"existencia_anterior" numeric(12, 2) NOT NULL,
	"existencia_nueva" numeric(12, 2) NOT NULL,
	"motivo" text NOT NULL,
	"origen" "origen_movimiento" DEFAULT 'panel' NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "productos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sku" text NOT NULL,
	"nombre" text NOT NULL,
	"descripcion" text,
	"categoria" text NOT NULL,
	"unidad" text NOT NULL,
	"precio_base" numeric(12, 2) NOT NULL,
	"cantidad_minima" numeric(12, 2) DEFAULT '1' NOT NULL,
	"multiplo" numeric(12, 2) DEFAULT '1' NOT NULL,
	"permite_decimal" boolean DEFAULT false NOT NULL,
	"sinonimos" text[] DEFAULT '{}' NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"imagen_url" text,
	"existencia" numeric(12, 2) DEFAULT '0' NOT NULL,
	"existencia_minima" numeric(12, 2) DEFAULT '10' NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "productos_sku_unique" UNIQUE("sku")
);
--> statement-breakpoint
CREATE TABLE "reglas_precio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"producto_id" uuid NOT NULL,
	"tipo" "tipo_regla" DEFAULT 'volumen' NOT NULL,
	"cantidad_min" numeric(12, 2) NOT NULL,
	"pct" numeric(5, 4) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversaciones" ADD CONSTRAINT "conversaciones_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_items" ADD CONSTRAINT "cotizacion_items_cotizacion_id_cotizaciones_id_fk" FOREIGN KEY ("cotizacion_id") REFERENCES "public"."cotizaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizacion_items" ADD CONSTRAINT "cotizacion_items_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_conversacion_id_conversaciones_id_fk" FOREIGN KEY ("conversacion_id") REFERENCES "public"."conversaciones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes" ADD CONSTRAINT "mensajes_conversacion_id_conversaciones_id_fk" FOREIGN KEY ("conversacion_id") REFERENCES "public"."conversaciones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglas_precio" ADD CONSTRAINT "reglas_precio_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cotizacion_items_cot_sku" ON "cotizacion_items" USING btree ("cotizacion_id","sku");--> statement-breakpoint
CREATE INDEX "mensajes_conversacion_idx" ON "mensajes" USING btree ("conversacion_id","creado_en");--> statement-breakpoint
CREATE UNIQUE INDEX "reglas_precio_prod_tipo_min" ON "reglas_precio" USING btree ("producto_id","tipo","cantidad_min");