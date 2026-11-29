-- AlterEnum
ALTER TYPE "ChallengeMetric" ADD VALUE 'REPS';

-- CreateEnum
CREATE TYPE "ChallengeKind" AS ENUM ('RACE', 'STREAK', 'FIRST_TO_LIFT', 'BEST_LIFT', 'TARGET_RACE', 'TEAM_GOAL');

-- CreateEnum
CREATE TYPE "LiftMeasure" AS ENUM ('HEAVIEST', 'ONE_RM', 'MOST_REPS');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('CONFIRMED', 'DISMISSED');

-- AlterTable
ALTER TABLE "challenges" ADD COLUMN     "kind" "ChallengeKind" NOT NULL DEFAULT 'RACE',
ADD COLUMN     "exercise_id" VARCHAR(100),
ADD COLUMN     "muscle" VARCHAR(50),
ADD COLUMN     "target_value" DECIMAL(12,2),
ADD COLUMN     "target_reps" INTEGER,
ADD COLUMN     "lift_measure" "LiftMeasure",
ADD COLUMN     "per_week" INTEGER,
ADD COLUMN     "weeks" INTEGER,
ADD COLUMN     "lives" INTEGER,
ADD COLUMN     "tz_offset_minutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ended_at" TIMESTAMPTZ(6),
ALTER COLUMN "metric" DROP NOT NULL;

-- CreateTable
CREATE TABLE "challenge_claims" (
    "id" UUID NOT NULL,
    "challenge_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_set_id" UUID,
    "status" "ClaimStatus" NOT NULL,
    "weight_kg" DECIMAL(8,2) NOT NULL,
    "reps" INTEGER NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "challenge_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "challenge_claims_challenge_id_user_id_idx" ON "challenge_claims"("challenge_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_claims_challenge_id_user_id_session_set_id_key" ON "challenge_claims"("challenge_id", "user_id", "session_set_id");

-- AddForeignKey
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_claims" ADD CONSTRAINT "challenge_claims_challenge_id_fkey" FOREIGN KEY ("challenge_id") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_claims" ADD CONSTRAINT "challenge_claims_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_claims" ADD CONSTRAINT "challenge_claims_session_set_id_fkey" FOREIGN KEY ("session_set_id") REFERENCES "session_sets"("id") ON DELETE SET NULL ON UPDATE CASCADE;