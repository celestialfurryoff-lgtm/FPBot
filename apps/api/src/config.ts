import "dotenv/config";

export interface ApiEnv {
  port: number;
  host: string;
  publicUrl: string;
  webOrigin: string;
  clientId: string;
  clientSecret: string;
  guildId: string;
  redirectUri: string;
  databasePath: string;
  sessionSecret: string;
  internalToken: string;
  internalPort: number;
  /** Base URL du serveur interne du bot (boucle locale, ou tunnel si l'API est hébergée). */
  botUrl: string;
  production: boolean;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Variable d'environnement manquante : ${name}. Copie .env.example vers .env et complète-la.`);
  }
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

/**
 * Un PORT vide, `0` ou hors plage ferait écouter l'API sur un port aléatoire,
 * alors que Vite pointe sur 3001. On revient explicitement au port attendu.
 */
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

export function loadApiEnv(): ApiEnv {
  const clientId = required("DISCORD_CLIENT_ID");
  const guildId = required("GUILD_ID");
  if (!/^\d{5,25}$/.test(guildId)) {
    throw new Error("GUILD_ID doit être l'identifiant numérique du serveur Discord.");
  }
  const publicUrl = optional("PUBLIC_URL", "http://localhost:3001").replace(/\/$/, "");
  const webOrigin = optional("WEB_ORIGIN", "http://localhost:5173").replace(/\/$/, "");
  const internalPort = portFrom("INTERNAL_PORT", 3002);
  return {
    port: portFrom("PORT", 3001),
    host: optional("HOST", "127.0.0.1"),
    publicUrl,
    webOrigin,
    clientId,
    clientSecret: required("DISCORD_CLIENT_SECRET"),
    guildId,
    redirectUri: optional("DISCORD_REDIRECT_URI", `${publicUrl}/api/auth/discord/callback`),
    databasePath: optional("DATABASE_PATH", "./data/mochi.db"),
    sessionSecret: required("SESSION_SECRET"),
    internalToken: required("INTERNAL_TOKEN"),
    internalPort,
    botUrl: optional("BOT_INTERNAL_URL", `http://127.0.0.1:${internalPort}`).replace(/\/$/, ""),
    production: process.env.NODE_ENV === "production",
  };
}
