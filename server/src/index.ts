import express from "express";
import cors from "cors";
import "dotenv/config";
import { prisma } from "./lib/prisma.js";
import exercisesRouter from "./routes/exercises.js";
import authRouter from "./routes/auth.js";
import googleAuthRouter from "./routes/googleAuth.js";
import programsRouter from "./routes/programs.js";
import routinesRouter from "./routes/routines.js";
import workoutsRouter from "./routes/workouts.js";
import friendsRouter from "./routes/friends.js";
import usersRouter from "./routes/users.js";
import sharesRouter from "./routes/shares.js";
import challengesRouter from "./routes/challenges.js";
import leaderboardRouter from "./routes/leaderboard.js";
import messagesRouter from "./routes/messages.js";
import foodsRouter from "./routes/foods.js";
import nutritionRouter from "./routes/nutrition.js";
import aiRouter from "./routes/ai.js";
import settingsRouter from "./routes/settings.js";
import statsRouter from "./routes/stats.js";
import { checkAuthConfig } from "./lib/token.js";
import { requireAuth } from "./middleware/requireAuth.js";
import { requireVerified } from "./middleware/requireVerified.js";
import { logLlm, warmUp } from "./lib/ai/llm.js";

// Stop immediately if JWT_SECRET is missing
checkAuthConfig();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Middleware
app.use(cors());
// A profile photo is larger than the default 100 kB limit
app.use("/api/users/me/avatar", express.json({ limit: "4mb" }));
app.use(express.json());

app.use("/api/auth/google", googleAuthRouter);
app.use("/api/auth", authRouter);
// Training data is only available once the email address is verified
app.use("/api/programs", requireAuth, requireVerified, programsRouter);
app.use("/api/routines", requireAuth, requireVerified, routinesRouter);
app.use("/api/workouts", requireAuth, requireVerified, workoutsRouter);
app.use("/api/friends", requireAuth, requireVerified, friendsRouter);
app.use("/api/users", requireAuth, requireVerified, usersRouter);
app.use("/api/shares", requireAuth, requireVerified, sharesRouter);
app.use("/api/challenges", requireAuth, requireVerified, challengesRouter);
app.use("/api/leaderboard", requireAuth, requireVerified, leaderboardRouter);
app.use("/api/messages", requireAuth, requireVerified, messagesRouter);
app.use("/api/foods", requireAuth, requireVerified, foodsRouter);
app.use("/api/nutrition", requireAuth, requireVerified, nutritionRouter);
app.use("/api/ai", requireAuth, requireVerified, aiRouter);
app.use("/api/settings", requireAuth, requireVerified, settingsRouter);
app.use("/api/stats", requireAuth, requireVerified, statsRouter);

app.use("/api/exercises", exercisesRouter);

// API health check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    message: "Repsy API is running",
  });
});

// Database health check
app.get("/api/health/db", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      status: "ok",
      database: "connected",
      message: "Repsy PostgreSQL connection successful",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    res.status(503).json({
      status: "error",
      database: "disconnected",
      message: "Unable to connect to PostgreSQL",
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Repsy API running at http://localhost:${PORT}`);
  if ((process.env.AI_PARSER ?? "hybrid").toLowerCase() !== "rules") void warmUp(logLlm());
});