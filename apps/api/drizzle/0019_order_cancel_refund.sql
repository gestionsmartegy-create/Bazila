CREATE TYPE "public"."refund_status" AS ENUM('none', 'to_refund', 'refunded');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "cancel_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "refund_status" "refund_status" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "refunded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "refund_ref" text;--> statement-breakpoint
-- Commandes déjà payées en ligne puis annulées (ex. BZ-8577) : remboursement à faire.
UPDATE "orders" SET "refund_status" = 'to_refund'
WHERE "status" = 'cancelled' AND EXISTS (
  SELECT 1 FROM "payments" p WHERE p."order_id" = "orders"."id" AND p."status" = 'succeeded' AND p."provider" <> 'cash'
);
