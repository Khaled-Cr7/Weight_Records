# Repsy

Repsy is a cross-platform mobile app for collaborative fitness training and AI meal logging, built as a Final Year Project at Asia Pacific University (APU).

- **Workouts:** sets are logged with quick-tap grids instead of the keyboard, with routines, programs and a rest timer.
- **Social:** friends can chat, share routines and programs that copy with their full structure, join challenges and compare on leaderboards.
- **Nutrition:** meals can be logged by typing a sentence ("Log by text"), and you can ask questions about your food diary. Barcode scanning and custom foods are also supported.
- **AI:** both AI features run on a small local model through Ollama. Every calorie value comes from the food database (USDA FoodData Central and Open Food Facts).

## Project structure

| Folder | Contents |
|---|---|
| `mobile/` | React Native app (Expo Router, TypeScript, NativeWind, Zustand), run in Expo Go |
| `server/` | REST API (Node.js, Express 5, Prisma 7, PostgreSQL) |
| `server/prisma/` | Database schema and migrations |
| `server/src/lib/ai/` | Meal parser: rules, Ollama model, food matching and the AI check |
| `server/data/` | Exercise library and ready-made programs used by the seed scripts |

## Requirements

- Node.js 22 or newer
- Docker Desktop (for PostgreSQL)
- [Ollama](https://ollama.com), with the two models used by the app:
  ```
  ollama pull qwen2.5:1.5b
  ollama pull qwen2.5:3b
  ```
- The Expo Go app on an Android phone or emulator, on the same Wi-Fi network as the computer

## Running the project

### 1. Server

```
cd server
cp .env.example .env        # set POSTGRES_PASSWORD (also in DATABASE_URL) and JWT_SECRET
npm install
docker compose up -d        # starts PostgreSQL on 127.0.0.1:5432
npx prisma migrate deploy --config prisma7.config.ts
npx prisma generate --config prisma7.config.ts

# Load the food database (113,655 foods, 88,000 portions) and the 876 exercises
docker cp data/reference-data.dump repsy-postgres:/tmp/reference-data.dump
docker exec repsy-postgres pg_restore -U repsy -d repsy_db --data-only --no-owner /tmp/reference-data.dump

npm run seed:programs
npm run seed:dev-user       # optional test account
npm run dev                 # API on http://localhost:3000
```

Email is optional. If no SMTP account is set in `.env`, the verification and password reset codes are printed in the server terminal, so new accounts can still be created. `seed:dev-user` creates an already verified test account (see `src/scripts/seedDevUser.ts`).

The exercise images load from GitHub, so the phone needs internet access.

`data/reference-data.dump` holds only the food, portion and exercise tables, built from USDA FoodData Central and Open Food Facts. It contains no user accounts or user data. Restore it once, right after the migrations, into an empty database.

To rebuild the food database from the original sources instead, skip the restore, run `npm run seed:exercises`, download the USDA and Open Food Facts CSV files, then run:

```
npm run import:foods -- usda --type foundation --dir "<FoodData_Central_foundation_food_csv folder>"
npm run import:foods -- usda --type sr --dir "<FoodData_Central_sr_legacy_food_csv folder>"
npm run import:foods -- usda --type fndds --dir "<FoodData_Central_survey_food_csv folder>"
npm run import:foods -- off --file "<en.openfoodfacts.org.products.csv.gz>"
```

### 2. Mobile app

```
cd mobile
npm install
npx expo start
```

Scan the QR code with Expo Go. The app finds the API on the computer running Expo, at port 3000. If it cannot, copy `mobile/.env.example` to `mobile/.env` and set `EXPO_PUBLIC_API_URL`.

## Tests and evaluation scripts

Run these from `server/`:

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript check of the server |
| `npm run ai:eval` | Rule-based meal parser on the evaluation set (foods and grams) |
| `npm run ai:check-eval -- --set clean` | The full AI path (model and check) on the 125 evaluation sentences |
| `npm run ai:ask-eval` | Answers of the "Ask about food" feature |

## Notes

- Secrets live only in `server/.env`, which is not included. Use `.env.example` as the template.
- No hosted AI service is used, and user data is never sent to an online language model.
