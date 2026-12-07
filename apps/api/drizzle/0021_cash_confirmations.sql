ALTER TABLE "orders" ADD COLUMN "buyer_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "cash_confirmations" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
-- Commandes en espèces déjà soldées (paiement « réussi ») : les deux confirmations sont reprises à la date de livraison.
UPDATE "orders" o SET
  "buyer_confirmed_at" = COALESCE(o."delivered_at", o."updated_at"),
  "cash_confirmations" = (
    SELECT COALESCE(jsonb_object_agg(x.producer_id, to_char(COALESCE(o."delivered_at", o."updated_at") AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), '{}'::jsonb)
    FROM (SELECT DISTINCT i."producer_id" FROM "order_items" i WHERE i."order_id" = o."id") x
  )
WHERE o."payment_method" = 'cash_on_delivery'
  AND o."status" IN ('delivered', 'picked_up')
  AND EXISTS (SELECT 1 FROM "payments" p WHERE p."order_id" = o."id" AND p."provider" = 'cash' AND p."status" = 'succeeded');
