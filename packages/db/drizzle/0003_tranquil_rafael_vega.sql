ALTER TABLE "productos" ADD COLUMN "atributos" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "codigos" text[] DEFAULT '{}' NOT NULL;