CREATE TABLE "market_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_name" text NOT NULL,
	"search_name" text NOT NULL,
	"category" "product_category" NOT NULL,
	"price_per_kg" integer NOT NULL,
	"trend_pct" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'Marché Sandaga, Dakar' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_prices_search_name_unique" UNIQUE("search_name")
);
