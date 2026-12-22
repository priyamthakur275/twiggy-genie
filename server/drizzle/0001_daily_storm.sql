ALTER TABLE "user_profiles" DROP CONSTRAINT "user_profiles_budget_check";--> statement-breakpoint
DROP INDEX "api_tokens_hash_idx";--> statement-breakpoint
DROP INDEX "carts_user_unique_idx";--> statement-breakpoint
DROP INDEX "orders_confirmation_unique_idx";--> statement-breakpoint
DROP INDEX "users_email_idx";--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "stage" text DEFAULT 'primary' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "parent_confirmation_id" text;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "delivery_address" text NOT NULL;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "delivery_city" text NOT NULL;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "delivery_lat" double precision NOT NULL;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "delivery_lng" double precision NOT NULL;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "eta_estimated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "over_budget" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "budget_limit" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN "requires_second_confirmation" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_budget_check" CHECK ("user_profiles"."default_budget" >= 0);