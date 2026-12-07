-- CreateTable
CREATE TABLE "ai_food_choices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phrase_key" VARCHAR(120) NOT NULL,
    "food_id" UUID,
    "custom_food_id" UUID,
    "uses" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ai_food_choices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_food_choices_user_id_phrase_key_key" ON "ai_food_choices"("user_id", "phrase_key");

-- AddForeignKey
ALTER TABLE "ai_food_choices" ADD CONSTRAINT "ai_food_choices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_food_choices" ADD CONSTRAINT "ai_food_choices_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_food_choices" ADD CONSTRAINT "ai_food_choices_custom_food_id_fkey" FOREIGN KEY ("custom_food_id") REFERENCES "custom_foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;