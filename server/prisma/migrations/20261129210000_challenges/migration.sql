-- CreateEnum
CREATE TYPE "ChallengeMetric" AS ENUM ('WORKOUTS', 'VOLUME', 'SETS', 'DURATION');

-- CreateEnum
CREATE TYPE "ChallengeMemberStatus" AS ENUM ('INVITED', 'JOINED');

-- CreateTable
CREATE TABLE "challenges" (
    "id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "metric" "ChallengeMetric" NOT NULL,
    "start_at" TIMESTAMPTZ(6) NOT NULL,
    "end_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_members" (
    "id" UUID NOT NULL,
    "challenge_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "ChallengeMemberStatus" NOT NULL DEFAULT 'INVITED',
    "invited_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joined_at" TIMESTAMPTZ(6),

    CONSTRAINT "challenge_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "challenges_creator_id_idx" ON "challenges"("creator_id");

-- CreateIndex
CREATE INDEX "challenge_members_user_id_idx" ON "challenge_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_members_challenge_id_user_id_key" ON "challenge_members"("challenge_id", "user_id");

-- AddForeignKey
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_members" ADD CONSTRAINT "challenge_members_challenge_id_fkey" FOREIGN KEY ("challenge_id") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_members" ADD CONSTRAINT "challenge_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;