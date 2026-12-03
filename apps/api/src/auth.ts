import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Response } from "express";
import {
  createSession,
  deleteSession,
  getSession,
  updateSessionTokens,
  type DB,
  type SessionRow,
} from "@mochi/db";
import type { ApiEnv } from "./config.js";

export const SESSION_COOKIE = "mochi_session";
export const STATE_COOKIE = "mochi_oauth_state";
const SESSION_DAYS = 7;

export interface DiscordTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
}

export interface DiscordProfile {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
}

export interface DiscordGuild {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
  approximate_member_count?: number;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newState(secret: string): string {
  const nonce = randomBytes(24).toString("base64url");
  const signature = createHmac("sha256", secret).update(nonce).digest("base64url");
  return `${nonce}.${signature}`;
}

/** Vérifie le double-submit cookie et la signature HMAC du state OAuth. */
export function validState(secret: string, state: unknown, cookieState: unknown): boolean {
  if (typeof state !== "string" || typeof cookieState !== "string" || state !== cookieState) return false;
  const [nonce, signature] = state.split(".");
  if (!nonce || !signature) return false;
  const expected = createHmac("sha256", secret).update(nonce).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function authorizeUrl(env: ApiEnv, state: string): string {
  const params = new URLSearchParams({
    client_id: env.clientId,
    response_type: "code",
    redirect_uri: env.redirectUri,
    scope: "identify guilds",
    state,
    prompt: "consent",
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

async function tokenRequest(body: URLSearchParams): Promise<DiscordTokens> {
  const response = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Discord OAuth2 (${response.status}) : ${text.slice(0, 200)}`);
  }
  return (await response.json()) as DiscordTokens;
}

export function exchangeCode(env: ApiEnv, code: string): Promise<DiscordTokens> {
  return tokenRequest(
    new URLSearchParams({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: env.redirectUri,
    }),
  );
}

export function refreshTokens(env: ApiEnv, refreshToken: string): Promise<DiscordTokens> {
  return tokenRequest(
    new URLSearchParams({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );
}

export async function fetchProfile(accessToken: string): Promise<DiscordProfile> {
  const response = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Profil Discord inaccessible (${response.status})`);
  return (await response.json()) as DiscordProfile;
}

export async function fetchUserGuilds(accessToken: string): Promise<DiscordGuild[]> {
  const response = await fetch("https://discord.com/api/users/@me/guilds", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Liste des serveurs inaccessible (${response.status})`);
  return (await response.json()) as DiscordGuild[];
}

export function canManage(guild: DiscordGuild): boolean {
  try {
    const permissions = BigInt(guild.permissions);
    const ADMINISTRATOR = 1n << 3n;
    const MANAGE_GUILD = 1n << 5n;
    return guild.owner || (permissions & ADMINISTRATOR) !== 0n || (permissions & MANAGE_GUILD) !== 0n;
  } catch {
    return false;
  }
}

export function userAvatarUrl(profile: { id: string; avatar: string | null }): string {
  if (profile.avatar) {
    return `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=256`;
  }
  const index = Number((BigInt(profile.id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

export function guildIconUrl(guildId: string, icon: string | null): string | null {
  return icon ? `https://cdn.discordapp.com/icons/${guildId}/${icon}.png?size=128` : null;
}

export function startSession(db: DB, tokens: DiscordTokens, profile: DiscordProfile): string {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  createSession(db, {
    token_hash: hashToken(token),
    user_id: profile.id,
    username: profile.username,
    global_name: profile.global_name,
    avatar: profile.avatar,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_expires_at: now + tokens.expires_in * 1000,
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString(),
  });
  return token;
}

export interface CookieSecurity {
  sameSite: "lax" | "none";
  secure: boolean;
}

/** Site (protocole + hôte) d'une URL, pour savoir si deux URLs sont same-site. */
function siteOf(value: string): string {
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.hostname}`;
  } catch {
    return value;
  }
}

/**
 * Dashboard et API sur le même site (localhost:5173 ↔ localhost:3001, ou même
 * domaine) → cookie `Lax`. Dashboard hébergé ailleurs (Vercel ↔ tunnel) → `None`,
 * obligatoirement `Secure`, sinon le navigateur ne renvoie pas la session.
 */
export function cookieSecurity(env: ApiEnv): CookieSecurity {
  const crossSite = siteOf(env.webOrigin) !== siteOf(env.publicUrl);
  return {
    sameSite: crossSite ? "none" : "lax",
    secure: crossSite || env.publicUrl.startsWith("https://"),
  };
}

export function setSessionCookie(response: Response, env: ApiEnv, token: string): void {
  const security = cookieSecurity(env);
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: security.sameSite,
    secure: security.secure,
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearSessionCookie(response: Response, env: ApiEnv): void {
  const security = cookieSecurity(env);
  response.clearCookie(SESSION_COOKIE, {
    sameSite: security.sameSite,
    secure: security.secure,
    path: "/",
  });
}

/** Rafraîchit le jeton Discord si nécessaire et met la session à jour. */
export async function ensureAccessToken(env: ApiEnv, db: DB, session: SessionRow): Promise<string> {
  if (session.token_expires_at > Date.now() + 60_000) return session.access_token;
  if (!session.refresh_token) throw new Error("Session Discord expirée");
  const tokens = await refreshTokens(env, session.refresh_token);
  updateSessionTokens(db, session.token_hash, {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? null,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  });
  session.access_token = tokens.access_token;
  if (tokens.refresh_token) session.refresh_token = tokens.refresh_token;
  session.token_expires_at = Date.now() + tokens.expires_in * 1000;
  return tokens.access_token;
}

export function loadSession(db: DB, token: string | undefined): SessionRow | null {
  if (!token) return null;
  return getSession(db, hashToken(token)) ?? null;
}

export function destroySession(db: DB, token: string | undefined): void {
  if (token) deleteSession(db, hashToken(token));
}

const guildCache = new Map<string, { at: number; guilds: DiscordGuild[] }>();
const CACHE_MS = 60_000;

export async function manageableGuilds(
  env: ApiEnv,
  db: DB,
  session: SessionRow,
): Promise<DiscordGuild[]> {
  const cached = guildCache.get(session.user_id);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.guilds.filter(canManage);
  }
  const accessToken = await ensureAccessToken(env, db, session);
  const guilds = await fetchUserGuilds(accessToken);
  guildCache.set(session.user_id, { at: Date.now(), guilds });
  return guilds.filter(canManage);
}

export function invalidateGuildCache(userId: string): void {
  guildCache.delete(userId);
}
