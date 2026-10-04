CREATE TYPE "public"."offer_party" AS ENUM('buyer', 'producer');--> statement-breakpoint
CREATE TYPE "public"."offer_status" AS ENUM('open', 'countered', 'accepted', 'refused', 'expired', 'cancelled');--> statement-breakpoint
CREATE TABLE "offer_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"author" "offer_party" NOT NULL,
	"kind" text NOT NULL,
	"price_per_kg" integer,
	"qty_kg" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"producer_id" uuid NOT NULL,
	"status" "offer_status" DEFAULT 'open' NOT NULL,
	"qty_kg" integer NOT NULL,
	"current_price_per_kg" integer NOT NULL,
	"current_by" "offer_party" DEFAULT 'buyer' NOT NULL,
	"list_price_per_kg" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "negotiated_price_per_kg" integer;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "negotiated_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "offer_id" uuid;--> statement-breakpoint
ALTER TABLE "offer_messages" ADD CONSTRAINT "offer_messages_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_producer_id_users_id_fk" FOREIGN KEY ("producer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offers_producer_status_idx" ON "offers" USING btree ("producer_id","status");--> statement-breakpoint
CREATE INDEX "offers_buyer_idx" ON "offers" USING btree ("buyer_id");