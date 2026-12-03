import { Client, GatewayIntentBits, Partials } from "discord.js";
import { getConfig, getGameSettings, logEvent, openDatabase } from "@mochi/db";
import { loadBotEnv } from "./config.js";
import type { BotContext } from "./types.js";
import { GameManager } from "./games/manager.js";
import { registerEvents } from "./events/index.js";
import { startInternalServer } from "./internal/server.js";
import { startScheduler, updateBotStatus } from "./services/scheduler.js";
import { applyGuildBranding } from "./services/branding.js";
import { leaveAll } from "./services/music.js";

const env = loadBotEnv();
const db = openDatabase(env.databasePath);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildScheduledEvents,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel],
});

const manager = new GameManager(client, db, env);

const ctx: BotContext = {
  client,
  db,
  env,
  manager,
  getConfig: (guildId) => getConfig(db, guildId),
  getSettings: (guildId) => getGameSettings(db, guildId),
  log: (type, message, guildId = null) => logEvent(db, type, message, guildId),
  updateStatus: () => updateBotStatus(ctx),
};

registerEvents(client, ctx);
const internalServer = startInternalServer(ctx);
const stopScheduler = startScheduler(ctx);

const configuredGuild = client.guilds.cache.get(env.guildId);
if (configuredGuild) void applyGuildBranding(client, db, configuredGuild.id);

client.login(env.token).catch((error) => {
  const hint = /disallowed intent/i.test(error.message)
    ? " Active « Message Content Intent » dans le portail développeur Discord (Bot → Privileged Gateway Intents)."
    : "";
  console.error(`[bot] connexion impossible : ${error.message}.${hint}`);
  logEvent(db, "bot.error", `Connexion impossible : ${error.message}`);
  stopScheduler();
  internalServer.close();
  process.exit(1);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`\n[bot] arrêt (${signal})…`);
  stopScheduler();
  leaveAll(ctx);
  internalServer.close();
  await client.destroy();
  db.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  console.error("[bot] promesse rejetée", reason);
});
