import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { hashPassword } from "../lib/password.js";
import { signToken } from "../lib/token.js";
import { publicUser, userSelect } from "./auth.js";

// "Continue with Google" (free: Google's OAuth sign-in has no cost).
// Expo Go cannot use Google's native sign-in, so the server runs the web flow:
//   1. the app asks  POST /api/auth/google/begin {app}  for the Google address and a private "poll" key,
//      then opens the address in the phone's browser
//   2. the server sends the browser to Google; the user picks an account
//   3. Google sends the browser back to  GET /api/auth/google/callback  (this server)
//   4. the server finds or creates the user and shows a page that opens the app with a one-time code
//   5. the app swaps the code for a normal sign-in token:  POST /api/auth/google/exchange
//      Chrome does not always let that page jump back into Expo Go, so while the browser is open the app
//      also asks  POST /api/auth/google/poll {poll}  and gets the same sign-in as soon as it is ready.
// Google only accepts http redirect addresses on "localhost", so on an Android phone or emulator
// run  adb reverse tcp:3000 tcp:3000  so the phone's localhost:3000 reaches this computer.

const router = Router();

const PORT = Number(process.env.PORT) || 3000;
const clientId = () => process.env.GOOGLE_CLIENT_ID?.trim() || "";
const clientSecret = () => process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
const redirectUri = () => process.env.GOOGLE_REDIRECT_URI?.trim() || `http://localhost:${PORT}/api/auth/google/callback`;
export const googleConfigured = () => clientId() !== "" && clientSecret() !== "";

const TEN_MINUTES = 10 * 60 * 1000;
const TWO_MINUTES = 2 * 60 * 1000;

// Waiting sign-ins (state -> where to return) and finished ones (one-time code -> user). Kept in memory:
// both live for minutes only, and a server restart just means trying again.
const pending = new Map<string, { app: string; verifier: string; poll: string | null; expires: number }>();
const finished = new Map<string, { userId: string; isNew: boolean; expires: number }>();
// poll key -> the result once Google is done (a one-time code, or an error to show)
const polls = new Map<string, { code: string | null; error: string | null; expires: number }>();
function sweep() {
  const now = Date.now();
  for (const [k, v] of pending) if (v.expires < now) pending.delete(k);
  for (const [k, v] of finished) if (v.expires < now) finished.delete(k);
  for (const [k, v] of polls) if (v.expires < now) polls.delete(k);
}

const random = (bytes = 32) => randomBytes(bytes).toString("base64url");

// Only links back into the app are allowed (never an outside website)
function safeAppLink(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 300) return null;
  return /^(?:exp|exps|repsy):\/\/[^\s]+$/i.test(raw) ? raw : null;
}

function backToApp(app: string, params: Record<string, string>): string {
  const url = new URL(app);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Chrome often refuses to jump from a page straight into an app without a tap, so the last step is a
// small page: it tries to open the app, and has a button that always works because the user taps it.
function returnPage(res: import("express").Response, link: string, ok: boolean) {
  const title = ok ? "Signed in with Google" : "Google sign-in did not finish";
  const line = ok ? "Repsy should open by itself in a moment. If it does not, tap the button." : "Go back to Repsy and try again.";
  res
    .status(200)
    .set("Cache-Control", "no-store")
    .set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'")
    .type("html")
    .send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B1422;color:#F1F5FB;font-family:system-ui,sans-serif}
.card{background:#142238;border:1px solid #263B55;border-radius:20px;padding:28px 24px;margin:20px;max-width:360px;text-align:center}
h1{font-size:20px;margin:0 0 8px}p{color:#91A5C0;margin:0 0 22px;font-size:15px}
a{display:block;background:#8CB5EC;color:#0B1422;text-decoration:none;font-weight:700;padding:15px;border-radius:14px;font-size:16px}
</style></head><body><div class="card"><h1>${title}</h1><p>${line}</p><a id="go" href="${esc(link)}">Return to Repsy</a></div>
<script>setTimeout(function(){location.href=document.getElementById("go").href},150)</script></body></html>`);
}

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});

// GET /api/auth/google/status -> whether the button can be used
router.get("/status", (_req, res) => {
  res.json({ enabled: googleConfigured() });
});

// GET /api/auth/google/start?app=exp://...  (opened in the browser)
router.get("/start", limiter, (req, res) => {
  const app = safeAppLink(req.query.app);
  if (!app) {
    res.status(400).send("Open this from the Repsy app.");
    return;
  }
  if (!googleConfigured()) {
    res.redirect(backToApp(app, { error: "Google sign-in is not set up on the server yet." }));
    return;
  }
  res.redirect(googleUrl(app, null));
});

// POST /api/auth/google/begin { app } -> { url, poll }   (the app opens url, and polls with poll)
router.post("/begin", limiter, (req, res) => {
  const app = safeAppLink(req.body?.app);
  if (!app) {
    res.status(400).json({ error: "Invalid return link" });
    return;
  }
  if (!googleConfigured()) {
    res.status(503).json({ error: "Google sign-in is not set up on the server yet." });
    return;
  }
  const poll = random();
  polls.set(poll, { code: null, error: null, expires: Date.now() + TEN_MINUTES });
  res.json({ url: googleUrl(app, poll), poll });
});

function googleUrl(app: string, poll: string | null): string {
  sweep();
  const state = random();
  const verifier = random(48);
  pending.set(state, { app, verifier, poll, expires: Date.now() + TEN_MINUTES });

  const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.search = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return google.toString();
}

type GoogleProfile = { sub: string; email: string; emailVerified: boolean; name: string | null };

// Swaps Google's code for the user's Google profile
async function googleProfile(code: string, verifier: string): Promise<GoogleProfile> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId(),
      client_secret: clientSecret(),
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10000),
  });
  const body = (await r.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!r.ok || !body.id_token) throw new Error(`Google token request failed: ${body.error ?? r.status}`);

  // The ID token came straight from Google over HTTPS with our secret, so (per Google's docs) its
  // claims can be read without checking the signature. We still check who it was made for.
  const claims = JSON.parse(Buffer.from(body.id_token.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, unknown>;
  const issuerOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!issuerOk || claims.aud !== clientId() || typeof claims.sub !== "string" || typeof claims.email !== "string") {
    throw new Error("Google ID token did not match this app");
  }
  if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now()) throw new Error("Google ID token expired");
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    name: typeof claims.name === "string" ? claims.name : null,
  };
}

// A free username from the email ("Khaled.Ali99@gmail.com" -> "khaled_ali99", then "khaled_ali99_2", ...)
async function freeUsername(email: string): Promise<string> {
  let base = email.split("@")[0]!.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
  if (base.length < 3) base = `user_${base}`.slice(0, 24);
  for (let i = 1; i < 50; i++) {
    const name = i === 1 ? base : `${base}_${i}`;
    if (!(await prisma.user.findUnique({ where: { username: name }, select: { id: true } }))) return name;
  }
  return `${base.slice(0, 16)}_${random(6).toLowerCase().replace(/[^a-z0-9]/g, "")}`.slice(0, 30);
}

// Finds the user for a Google account: linked before, or same verified email, or a new account
async function userFor(g: GoogleProfile): Promise<{ userId: string; isNew: boolean }> {
  const linked = await prisma.user.findUnique({ where: { googleId: g.sub }, select: { id: true } });
  if (linked) return { userId: linked.id, isNew: false };

  // Only link an existing account when Google says it owns that email
  if (!g.emailVerified) throw new Error("unverified");
  const byEmail = await prisma.user.findUnique({ where: { email: g.email }, select: { id: true, emailVerifiedAt: true } });
  if (byEmail) {
    await prisma.user.update({ where: { id: byEmail.id }, data: { googleId: g.sub, emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date() } });
    return { userId: byEmail.id, isNew: false };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const user = await prisma.user.create({
        data: {
          email: g.email,
          username: await freeUsername(g.email),
          displayName: (g.name ?? g.email.split("@")[0]!).slice(0, 100),
          // No password yet: nobody knows this one. "Forgot password" can set a real one later.
          passwordHash: await hashPassword(random(32)),
          googleId: g.sub,
          emailVerifiedAt: new Date(),
          settings: { create: {} },
        },
        select: { id: true },
      });
      return { userId: user.id, isNew: true };
    } catch (error) {
      // Someone took the same username at the same moment: try another
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
  throw new Error("Could not create the account");
}

// GET /api/auth/google/callback?code=...&state=...  (Google sends the browser here; answers with the return page)
router.get("/callback", limiter, async (req, res) => {
  sweep();
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const wait = pending.get(state);
  if (!wait) {
    res.status(400).send("This sign-in link has expired. Go back to the Repsy app and try again.");
    return;
  }
  pending.delete(state); // each state works once
  const tell = (result: { code?: string; error?: string }) => {
    if (wait.poll && polls.has(wait.poll)) polls.set(wait.poll, { code: result.code ?? null, error: result.error ?? null, expires: Date.now() + TWO_MINUTES });
  };

  if (typeof req.query.error === "string") {
    tell({ error: req.query.error === "access_denied" ? "cancelled" : "Google sign-in did not finish." });
    returnPage(res, backToApp(wait.app, { error: req.query.error === "access_denied" ? "cancelled" : "Google sign-in did not finish." }), false);
    return;
  }
  const code = typeof req.query.code === "string" ? req.query.code : "";
  if (!code) {
    tell({ error: "Google sign-in did not finish." });
    returnPage(res, backToApp(wait.app, { error: "Google sign-in did not finish." }), false);
    return;
  }

  try {
    const profile = await googleProfile(code, wait.verifier);
    const { userId, isNew } = await userFor(profile);
    const once = random();
    finished.set(once, { userId, isNew, expires: Date.now() + TWO_MINUTES });
    tell({ code: once });
    returnPage(res, backToApp(wait.app, { code: once }), true);
  } catch (error) {
    const unverified = error instanceof Error && error.message === "unverified";
    if (!unverified) console.error("Google sign-in failed:", error);
    tell({ error: unverified ? "Your Google email is not verified." : "Google sign-in failed. Please try again." });
    returnPage(res, backToApp(wait.app, { error: unverified ? "Your Google email is not verified." : "Google sign-in failed. Please try again." }), false);
  }
});

// POST /api/auth/google/exchange { code } -> { token, user, isNew }
router.post("/exchange", limiter, async (req, res) => {
  sweep();
  await exchange(typeof req.body?.code === "string" ? req.body.code : "", res);
});

// POST /api/auth/google/poll { poll } -> 202 still waiting | 200 { token, user, isNew } | 400 { error }
// (no rate limit: the app keeps one request open while the Google page is open, with a key only it has)
router.post("/poll", async (req, res) => {
  sweep();
  const key = typeof req.body?.poll === "string" ? req.body.poll : "";
  // Hold the request up to 8 s until Google is done: Android pauses the app's timers while the
  // browser is in front, but an answer to a request already sent still reaches the app.
  const holdUntil = Date.now() + (req.body?.wait === false ? 0 : 8000);
  let result = polls.get(key);
  while (result && !result.code && !result.error && Date.now() < holdUntil && !res.closed) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    result = polls.get(key);
  }
  if (!result) {
    res.status(400).json({ error: "This Google sign-in has expired. Please try again." });
    return;
  }
  if (!result.code && !result.error) {
    res.status(202).json({ waiting: true });
    return;
  }
  polls.delete(key); // one use only
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }
  await exchange(result.code!, res);
});

async function exchange(code: string, res: import("express").Response) {
  const done = finished.get(code);
  if (!done) {
    res.status(400).json({ error: "This Google sign-in has expired. Please try again." });
    return;
  }
  finished.delete(code); // one use only
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: done.userId }, select: userSelect });
    res.json({ token: signToken(user.id), user: publicUser(user), isNew: done.isNew });
  } catch (error) {
    console.error("Google sign-in exchange failed:", error);
    res.status(500).json({ error: "Could not sign in" });
  }
}

export default router;
