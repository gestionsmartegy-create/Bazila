-- Parts par producteur (statut de chaque ligne) et annulation / remboursement d'une commande payée.
-- Réexécutable : le staging a déjà reçu ces colonnes (anciennes migrations 0018/0019 de la branche
-- mobile). Les reprises de données ne tournent que si la colonne vient d'être créée, pour ne pas
-- écraser l'avancement déjà saisi.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'refund_status') THEN
    CREATE TYPE "public"."refund_status" AS ENUM('none', 'to_refund', 'refunded');
  END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'order_items' AND column_name = 'status'
  ) THEN
    ALTER TABLE "order_items" ADD COLUMN "status" "order_status" DEFAULT 'pending_payment' NOT NULL;
    ALTER TABLE "order_items" ADD COLUMN "fulfilled_at" timestamp with time zone;
    -- Commandes existantes : chaque ligne reprend l'étape de sa commande.
    UPDATE "order_items" AS oi SET "status" = o."status",
      "fulfilled_at" = CASE WHEN o."status" IN ('delivered', 'picked_up', 'disputed') THEN o."delivered_at" END
    FROM "orders" AS o WHERE oi."order_id" = o."id";
  END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'refund_status'
  ) THEN
    ALTER TABLE "orders" ADD COLUMN "cancel_requested_at" timestamp with time zone;
    ALTER TABLE "orders" ADD COLUMN "cancel_reason" text;
    ALTER TABLE "orders" ADD COLUMN "refund_status" "refund_status" DEFAULT 'none' NOT NULL;
    ALTER TABLE "orders" ADD COLUMN "refunded_at" timestamp with time zone;
    ALTER TABLE "orders" ADD COLUMN "refund_ref" text;
    -- Commandes déjà payées en ligne puis annulées : remboursement à faire.
    UPDATE "orders" SET "refund_status" = 'to_refund'
    WHERE "status" = 'cancelled' AND EXISTS (
      SELECT 1 FROM "payments" p
      WHERE p."order_id" = "orders"."id" AND p."status" = 'succeeded' AND p."provider" <> 'cash'
    );
  END IF;
END $$;
