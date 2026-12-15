-- Profile photos uploaded from the phone's gallery (UAT feedback)
CREATE TABLE "avatar_photos" (
    "user_id" UUID NOT NULL,
    "mime" VARCHAR(30) NOT NULL,
    "data" BYTEA NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "avatar_photos_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "avatar_photos" ADD CONSTRAINT "avatar_photos_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
