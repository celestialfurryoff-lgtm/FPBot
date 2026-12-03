import "dotenv/config";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface BotEnv {
  token: string;
  clientId: string;
  internalToken: string;
  internalPort: number;
  databasePath: string;
  botName: string;
  dashboardUrl: string;
  guildId: string;
  /** Binaire yt-dlp (data/bin/yt-dlp(.exe) par défaut, sinon PATH). */
  ytdlpPath: string;
  ffmpegPath: string;
  /** Fichier sentinelle surveillé par le superviseur pour redémarrer le bot. */
  restartSentinel: string;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Variable d'environnement manquante : ${name}. Copie .env.example vers .env et complète-la.`,
    );
  }
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

/** Cherche un exécutable dans le PATH (Windows inclus) et renvoie son chemin absolu. */
function findInPath(names: string[]): string | null {
  const separator = process.platform === "win32" ? ";" : ":";
  for (const raw of (process.env.PATH ?? "").split(separator)) {
    const dir = raw.trim().replace(/^"(.*)"$/, "$1");
    if (!dir) continue;
    for (const name of names) {
      const candidate = resolve(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function portFrom(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    console.warn(`[env] ${name} invalide (${JSON.stringify(raw)}), utilisation de ${fallback}.`);
    return fallback;
  }
  return value;
}

export function loadBotEnv(): BotEnv {
  const guildId = required("GUILD_ID");
  if (!/^\d{5,25}$/.test(guildId)) {
    throw new Error("GUILD_ID doit être l'identifiant numérique du serveur Discord.");
  }
  const databasePath = optional("DATABASE_PATH", "./data/mochi.db");
  const localBinary = resolve(
    dirname(databasePath),
    "bin",
    process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp",
  );
  return {
    token: required("DISCORD_BOT_TOKEN"),
    clientId: required("DISCORD_CLIENT_ID"),
    internalToken: required("INTERNAL_TOKEN"),
    internalPort: portFrom("INTERNAL_PORT", 3002),
    databasePath,
    botName: optional("BOT_NAME", "Mochi"),
    dashboardUrl: optional("DASHBOARD_URL", optional("WEB_ORIGIN", "http://localhost:5173")),
    guildId,
    ytdlpPath:
      process.env.YTDLP_PATH?.trim() ||
      (existsSync(localBinary) ? localBinary : findInPath(["yt-dlp.exe", "yt-dlp"]) || "yt-dlp"),
    // yt-dlp veut un chemin absolu pour --ffmpeg-location, pas juste le nom du binaire.
    ffmpegPath:
      process.env.FFMPEG_PATH?.trim() ||
      findInPath(["ffmpeg.exe", "ffmpeg"]) ||
      "ffmpeg",
    restartSentinel:
      process.env.RESTART_SENTINEL?.trim() || resolve(dirname(databasePath), ".bot-restart"),
  };
}
