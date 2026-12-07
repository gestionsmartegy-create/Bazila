ALTER TABLE "kiosk_stock" ADD COLUMN "min_kg" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "kiosk_stock" ADD COLUMN "harvested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kiosk_stock" ADD COLUMN "sell_within_days" integer;--> statement-breakpoint
ALTER TABLE "kiosk_stock" ADD COLUMN "alerted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kiosks" ADD COLUMN "ninea" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "harvested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "promo_price_per_kg" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "promo_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "promo_note" text;