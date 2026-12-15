-- Stage D: Notifications Reliability, Idempotency, Outbox Delivery Tracking, and Preferences

ALTER TYPE "NotificationDeliveryStatus" ADD VALUE IF NOT EXISTS 'SKIPPED';

ALTER TABLE "notifications"
  ADD COLUMN IF NOT EXISTS "idempotency_key" VARCHAR(180);

CREATE UNIQUE INDEX IF NOT EXISTS "notifications_idempotency_key_key"
  ON "notifications"("idempotency_key");

CREATE INDEX IF NOT EXISTS "notifications_user_id_event_type_created_at_idx"
  ON "notifications"("user_id", "event_type", "created_at" DESC);

ALTER TABLE "notification_deliveries"
  ADD COLUMN IF NOT EXISTS "recipient_email" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "subject" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "payload_text" TEXT,
  ADD COLUMN IF NOT EXISTS "attempt_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "max_attempts" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS "last_attempt_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "next_retry_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "provider_message_id" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX IF NOT EXISTS "notification_deliveries_notification_id_channel_key"
  ON "notification_deliveries"("notification_id", "channel");

CREATE INDEX IF NOT EXISTS "notification_deliveries_channel_delivery_status_next_retry_at_idx"
  ON "notification_deliveries"("channel", "delivery_status", "next_retry_at");

ALTER TABLE "notification_deliveries"
  DROP CONSTRAINT IF EXISTS "notification_deliveries_attempt_bounds_chk";

ALTER TABLE "notification_deliveries"
  ADD CONSTRAINT "notification_deliveries_attempt_bounds_chk"
  CHECK ("attempt_count" >= 0 AND "max_attempts" >= 1 AND "attempt_count" <= "max_attempts");

CREATE TABLE IF NOT EXISTS "notification_preferences" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "in_app_enabled" BOOLEAN NOT NULL DEFAULT true,
  "email_enabled" BOOLEAN NOT NULL DEFAULT true,
  "assignments_enabled" BOOLEAN NOT NULL DEFAULT true,
  "tasks_deliverables_enabled" BOOLEAN NOT NULL DEFAULT true,
  "handovers_enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_preferences_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "notification_preferences_user_id_key"
  ON "notification_preferences"("user_id");
