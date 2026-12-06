-- CreateEnum
CREATE TYPE "MealType" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACKS');

-- CreateTable
CREATE TABLE "nutrition_goals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "calories" INTEGER NOT NULL,
    "protein" INTEGER NOT NULL,
    "carbs" INTEGER,
    "fat" INTEGER,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "nutrition_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "meal" "MealType" NOT NULL,
    "food_id" UUID,
    "custom_food_id" UUID,
    "name" VARCHAR(300) NOT NULL,
    "brand" VARCHAR(200),
    "grams" DECIMAL(8,2),
    "servings" DECIMAL(8,2),
    "portion_label" VARCHAR(150),
    "kcal" DECIMAL(8,2) NOT NULL,
    "protein" DECIMAL(8,2) NOT NULL,
    "carbs" DECIMAL(8,2) NOT NULL,
    "fat" DECIMAL(8,2) NOT NULL,
    "fiber" DECIMAL(8,2),
    "sugar" DECIMAL(8,2),
    "sodium_mg" DECIMAL(9,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "food_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "favorite_foods" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "food_id" UUID,
    "custom_food_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorite_foods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nutrition_goals_user_id_key" ON "nutrition_goals"("user_id");

-- CreateIndex
CREATE INDEX "food_logs_user_id_date_idx" ON "food_logs"("user_id", "date");

-- CreateIndex
CREATE INDEX "food_logs_user_id_created_at_idx" ON "food_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "favorite_foods_user_id_created_at_idx" ON "favorite_foods"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "favorite_foods_user_id_food_id_key" ON "favorite_foods"("user_id", "food_id");

-- CreateIndex
CREATE UNIQUE INDEX "favorite_foods_user_id_custom_food_id_key" ON "favorite_foods"("user_id", "custom_food_id");

-- AddForeignKey
ALTER TABLE "nutrition_goals" ADD CONSTRAINT "nutrition_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_custom_food_id_fkey" FOREIGN KEY ("custom_food_id") REFERENCES "custom_foods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_foods" ADD CONSTRAINT "favorite_foods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_foods" ADD CONSTRAINT "favorite_foods_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_foods" ADD CONSTRAINT "favorite_foods_custom_food_id_fkey" FOREIGN KEY ("custom_food_id") REFERENCES "custom_foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;