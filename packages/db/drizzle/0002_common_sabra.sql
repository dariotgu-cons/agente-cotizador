ALTER TABLE "cotizaciones" ADD COLUMN "moneda" text DEFAULT 'USD' NOT NULL;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD COLUMN "impuesto_nombre" text DEFAULT 'IVA' NOT NULL;