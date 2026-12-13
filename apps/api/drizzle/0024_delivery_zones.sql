ALTER TABLE "addresses" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "addresses" ADD COLUMN "department" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_zone" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_fee_to_agree" boolean DEFAULT false NOT NULL;