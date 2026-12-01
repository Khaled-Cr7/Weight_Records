-- CreateEnum
CREATE TYPE "FoodSource" AS ENUM ('USDA_FOUNDATION', 'USDA_SR_LEGACY', 'USDA_FNDDS', 'OPEN_FOOD_FACTS');

-- CreateTable
CREATE TABLE "foods" (
    "id" UUID NOT NULL,
    "source" "FoodSource" NOT NULL,
    "source_id" VARCHAR(40) NOT NULL,
    "name" VARCHAR(300) NOT NULL,
    "brand" VARCHAR(200),
    "category" VARCHAR(150),
    "is_generic" BOOLEAN NOT NULL,
    "popularity" INTEGER NOT NULL DEFAULT 0,
    "kcal" DECIMAL(8,2) NOT NULL,
    "protein" DECIMAL(8,2) NOT NULL,
    "carbs" DECIMAL(8,2) NOT NULL,
    "fat" DECIMAL(8,2) NOT NULL,
    "fiber" DECIMAL(8,2),
    "sugar" DECIMAL(8,2),
    "sat_fat" DECIMAL(8,2),
    "sodium_mg" DECIMAL(9,2),

    CONSTRAINT "foods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_portions" (
    "id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "grams" DECIMAL(8,2) NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "food_portions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_foods" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "brand" VARCHAR(80),
    "serving_label" VARCHAR(60) NOT NULL DEFAULT '1 serving',
    "serving_grams" DECIMAL(8,2),
    "kcal" DECIMAL(8,2) NOT NULL,
    "protein" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "carbs" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "fat" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "fiber" DECIMAL(8,2),
    "sugar" DECIMAL(8,2),
    "sodium_mg" DECIMAL(9,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "custom_foods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "foods_is_generic_idx" ON "foods"("is_generic");

-- CreateIndex
CREATE UNIQUE INDEX "foods_source_source_id_key" ON "foods"("source", "source_id");

-- CreateIndex
CREATE INDEX "food_portions_food_id_idx" ON "food_portions"("food_id");

-- CreateIndex
CREATE INDEX "custom_foods_user_id_name_idx" ON "custom_foods"("user_id", "name");

-- AddForeignKey
ALTER TABLE "food_portions" ADD CONSTRAINT "food_portions_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_foods" ADD CONSTRAINT "custom_foods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;