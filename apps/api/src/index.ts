import { existsSync } from "node:fs";
import { resolve } from "node:path";
import express, { type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import {
  deleteExpiredSessions,
  getSession,
  openDatabase,
  type DB,
  type SessionRow,
} from "@mochi/db";
import { loadApiEnv } from "./config.js";
import {
  SESSION_COOKIE,
  STATE_COOKIE,
  authorizeUrl,
  clearSessionCookie,
  cookieSecurity,
  destroySession,
  exchangeCode,
  fetchProfile,
  hashToken,
  newState,
  setSessionCookie,
  startSession,
  validState,
} from "./auth.js";
import { createRouter } from "./routes.js";
import { botHealth } from "./internal.js";

const env = loadApiEnv();
const db: DB = openDatabase(env.databasePath);
const app = express();

if (env.sessionSecret.length < 16) {
  console.warn("[api] SESSION_SECRET est court : utilise une chaîne aléatoire plus longue.");
}

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

function originVariants(value: string): string[] {
  try {
    const url = new URL(value);
    const origins = [url.origin];
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      const alternate = new URL(url.toString());
      alternate.hostname = url.hostname === "localhost" ? "127.0.0.1" : "localhost";
      origins.push(alternate.origin);
    }
    return origins;
  } catch {
    return [value];
  }
}

const allowedOrigins = new Set([...originVariants(env.webOrigin), ...originVariants(env.publicUrl)]);

/**
 * CORS : nécessaire quand le dashboard est hébergé ailleurs que l'API (Vercel).
 * Les cookies de session voyagent avec `credentials`, donc pas de wildcard.
 */
app.use((req, res, next) => {
  const raw = req.headers.origin;
  let origin: string | null = null;
  if (raw) {
    try {
      origin = new URL(raw).origin;
    } catch {
      origin = null;
    }
  }

  const allowed = origin !== null && allowedOrigins.has(origin);
  if (allowed && origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
    res.setHeader("Vary", "Origin");
  }

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (["GET", "HEAD"].includes(req.method) || !origin) return next();
  if (allowed) return next();
  res.status(403).json({ error: "Origine non autorisée." });
});

app.use((req, _res, next) => {
  const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
  if (token) {
    const session = getSession(db, hashToken(token));
    if (session) {
      (req as Request & { session?: SessionRow; sessionHash?: string }).session = session;
      (req as Request & { session?: SessionRow; sessionHash?: string }).sessionHash = session.token_hash;
    }
  }
  next();
});

app.get("/api/health", async (_req, res) => {
  res.json({ ok: true, botReachable: await botHealth(env), time: new Date().toISOString() });
});

app.get("/api/auth/discord", (req, res) => {
  const state = newState(env.sessionSecret);
  const security = cookieSecurity(env);
  res.cookie(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: security.sameSite,
    secure: security.secure,
    maxAge: 10 * 60 * 1000,
    path: "/",
  });
  res.redirect(authorizeUrl(env, state));
});

app.get("/api/auth/discord/callback", async (req, res) => {
  const { code, state, error } = req.query;
  const cookieState = req.cookies?.[STATE_COOKIE] as string | undefined;
  res.clearCookie(STATE_COOKIE, { path: "/" });

  if (error || !code || !state || !cookieState || !validState(env.sessionSecret, state, cookieState)) {
    res.redirect(`${env.webOrigin}/?auth=error`);
    return;
  }

  try {
    const tokens = await exchangeCode(env, String(code));
    const profile = await fetchProfile(tokens.access_token);
    const token = startSession(db, tokens, profile);
    setSessionCookie(res, env, token);
    res.redirect(`${env.webOrigin}/`);
  } catch (err) {
    console.error("[auth]", err);
    res.redirect(`${env.webOrigin}/?auth=error`);
  }
});

app.post("/api/auth/logout", (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
  destroySession(db, token);
  clearSessionCookie(res, env);
  res.json({ ok: true });
});

app.use("/api", createRouter(env, db));

const webDist = resolve(process.cwd(), "apps/web/dist");
if (existsSync(webDist)) {
  app.use(express.static(webDist, { index: false, maxAge: "1h" }));
  app.get("*", (req: Request, res: Response, next) => {
    if (req.path.startsWith("/api")) {
      res.status(404).json({ error: "Route inconnue." });
      return;
    }
    res.sendFile(resolve(webDist, "index.html"), (err) => {
      if (err) next(err);
    });
  });
} else {
  app.get("/", (_req, res) => {
    res
      .status(200)
      .type("text/plain")
      .send("Dashboard non compilé. Lance `npm run dev:web` ou `npm run build`.");
  });
}

deleteExpiredSessions(db);
setInterval(() => {
  try {
    deleteExpiredSessions(db);
  } catch (error) {
    console.error("[api] nettoyage des sessions", error);
  }
}, 60 * 60 * 1000).unref();

/**
 * Sur Vercel, la fonction est invoquée par la plateforme : pas de serveur à ouvrir.
 * En local et en auto-hébergement, on garde l'écoute HTTP classique.
 */
if (!process.env.VERCEL) {
  app.listen(env.port, env.host, () => {
    console.log(`[api] http://${env.host}:${env.port} — dashboard : ${env.webOrigin}`);
  });
}

export default app;
