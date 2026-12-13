CREATE TABLE "cash_commission_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"commission_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_ref" text,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"amount_fcfa" integer NOT NULL,
	"launch_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_commission_payments_provider_ref_unique" UNIQUE("provider_ref")
);
--> statement-breakpoint
CREATE TABLE "cash_commissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"producer_id" uuid NOT NULL,
	"amount_fcfa" integer NOT NULL,
	"status" text DEFAULT 'due' NOT NULL,
	"due_by" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"paid_via" text,
	"claim_reason" text,
	"claimed_at" timestamp with time zone,
	"decided_by" uuid,
	"decision_note" text,
	"refund_ref" text,
	"refunded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "buyer_reminders" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cash_commission_payments" ADD CONSTRAINT "cash_commission_payments_commission_id_cash_commissions_id_fk" FOREIGN KEY ("commission_id") REFERENCES "public"."cash_commissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_commissions" ADD CONSTRAINT "cash_commissions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_commissions" ADD CONSTRAINT "cash_commissions_producer_id_users_id_fk" FOREIGN KEY ("producer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_commissions" ADD CONSTRAINT "cash_commissions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_commission_payments_commission_idx" ON "cash_commission_payments" USING btree ("commission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_commissions_order_producer_uq" ON "cash_commissions" USING btree ("order_id","producer_id");--> statement-breakpoint
CREATE INDEX "cash_commissions_producer_idx" ON "cash_commissions" USING btree ("producer_id");--> statement-breakpoint
CREATE INDEX "cash_commissions_status_idx" ON "cash_commissions" USING btree ("status");