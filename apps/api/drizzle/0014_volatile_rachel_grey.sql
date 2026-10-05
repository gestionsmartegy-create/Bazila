CREATE TABLE "counter_sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kiosk_id" uuid NOT NULL,
	"by_user_id" uuid NOT NULL,
	"items" text NOT NULL,
	"total_fcfa" integer NOT NULL,
	"method" text NOT NULL,
	"customer_phone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kiosk_stock" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kiosk_id" uuid NOT NULL,
	"key" text NOT NULL,
	"product_name" text NOT NULL,
	"category" "product_category" NOT NULL,
	"stock_kg" integer DEFAULT 0 NOT NULL,
	"capacity_kg" integer DEFAULT 200 NOT NULL,
	"last_price_per_kg" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kiosk_id" uuid NOT NULL,
	"key" text NOT NULL,
	"delta_kg" integer NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"order_id" uuid,
	"by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "counter_sales" ADD CONSTRAINT "counter_sales_kiosk_id_kiosks_id_fk" FOREIGN KEY ("kiosk_id") REFERENCES "public"."kiosks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kiosk_stock" ADD CONSTRAINT "kiosk_stock_kiosk_id_kiosks_id_fk" FOREIGN KEY ("kiosk_id") REFERENCES "public"."kiosks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_kiosk_id_kiosks_id_fk" FOREIGN KEY ("kiosk_id") REFERENCES "public"."kiosks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "counter_sales_kiosk_idx" ON "counter_sales" USING btree ("kiosk_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "kiosk_stock_kiosk_key_idx" ON "kiosk_stock" USING btree ("kiosk_id","key");--> statement-breakpoint
CREATE INDEX "stock_movements_kiosk_idx" ON "stock_movements" USING btree ("kiosk_id","created_at");