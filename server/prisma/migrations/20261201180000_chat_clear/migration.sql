-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "cleared_at_a" TIMESTAMPTZ(6),
ADD COLUMN     "cleared_at_b" TIMESTAMPTZ(6);