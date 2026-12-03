import type { Client } from "discord.js";
import type { DB } from "@mochi/db";
import type { GuildConfig, GuildGameSettings, BotEventType } from "@mochi/shared";
import type { GameManager } from "./games/manager.js";
import type { BotEnv } from "./config.js";

export interface BotContext {
  client: Client;
  db: DB;
  env: BotEnv;
  manager: GameManager;
  getConfig(guildId: string): GuildConfig;
  getSettings(guildId: string): GuildGameSettings;
  log(type: BotEventType, message: string, guildId?: string | null): void;
  updateStatus(): Promise<void>;
}
