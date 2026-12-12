ALTER TABLE "reglas_precio" ADD COLUMN "activa" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "reglas_precio" ADD COLUMN "vigente_desde" date;--> statement-breakpoint
ALTER TABLE "reglas_precio" ADD COLUMN "vigente_hasta" date;