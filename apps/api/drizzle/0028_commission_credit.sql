CREATE TABLE "commission_credit_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"producer_id" uuid NOT NULL,
	"amount_fcfa" integer NOT NULL,
	"kind" text NOT NULL,
	"commission_id" uuid,
	"topup_id" uuid,
	"dedupe_key" text,
	"note" text,
	"by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commission_credit_entries_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "commission_credit_topups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"producer_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_ref" text,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"amount_fcfa" integer NOT NULL,
	"launch_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commission_credit_topups_provider_ref_unique" UNIQUE("provider_ref")
);
--> statement-breakpoint
ALTER TABLE "commission_credit_entries" ADD CONSTRAINT "commission_credit_entries_producer_id_users_id_fk" FOREIGN KEY ("producer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_credit_entries" ADD CONSTRAINT "commission_credit_entries_commission_id_cash_commissions_id_fk" FOREIGN KEY ("commission_id") REFERENCES "public"."cash_commissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_credit_entries" ADD CONSTRAINT "commission_credit_entries_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_credit_topups" ADD CONSTRAINT "commission_credit_topups_producer_id_users_id_fk" FOREIGN KEY ("producer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commission_credit_entries_producer_idx" ON "commission_credit_entries" USING btree ("producer_id","created_at");--> statement-breakpoint
CREATE INDEX "commission_credit_topups_producer_idx" ON "commission_credit_topups" USING btree ("producer_id");