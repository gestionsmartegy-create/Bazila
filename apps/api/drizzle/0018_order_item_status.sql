ALTER TABLE "order_items" ADD COLUMN "status" "order_status" DEFAULT 'pending_payment' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "fulfilled_at" timestamp with time zone;--> statement-breakpoint
-- Commandes existantes : chaque ligne reprend l'étape de sa commande.
UPDATE "order_items" AS oi SET "status" = o."status",
  "fulfilled_at" = CASE WHEN o."status" IN ('delivered', 'picked_up', 'disputed') THEN o."delivered_at" END
FROM "orders" AS o WHERE oi."order_id" = o."id";
