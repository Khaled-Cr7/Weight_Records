-- CreateEnum
CREATE TYPE "ShareKind" AS ENUM ('PROGRAM', 'ROUTINE');

-- CreateTable
CREATE TABLE "shares" (
    "id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "kind" "ShareKind" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "saved_at" TIMESTAMPTZ(6),

    CONSTRAINT "shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shares_recipient_id_created_at_idx" ON "shares"("recipient_id", "created_at");

-- CreateIndex
CREATE INDEX "shares_sender_id_idx" ON "shares"("sender_id");

-- AddForeignKey
ALTER TABLE "shares" ADD CONSTRAINT "shares_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shares" ADD CONSTRAINT "shares_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;