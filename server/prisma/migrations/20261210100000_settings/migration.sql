-- Settings screen: weekly workout goal, and codes for changing the email address
ALTER TYPE "EmailCodePurpose" ADD VALUE 'CHANGE_EMAIL';

ALTER TABLE "user_settings" ADD COLUMN "weekly_workout_goal" INTEGER NOT NULL DEFAULT 3;

-- Every user gets a settings row (older accounts may not have one)
INSERT INTO "user_settings" ("user_id", "updated_at")
SELECT "id", NOW() FROM "users"
ON CONFLICT ("user_id") DO NOTHING;
