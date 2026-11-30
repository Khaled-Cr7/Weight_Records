-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'EXERCISE';

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "edited_at" TIMESTAMPTZ(6),
ADD COLUMN     "exercise_id" VARCHAR(100);

-- CreateIndex
CREATE INDEX "messages_exercise_id_idx" ON "messages"("exercise_id");

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE SET NULL ON UPDATE CASCADE;