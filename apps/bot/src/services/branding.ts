import type { Client } from "discord.js";
import { getConfig, type DB } from "@mochi/db";

export async function applyGuildBranding(client: Client, db: DB, guildId: string): Promise<void> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;
  const config = getConfig(db, guildId);
  const me = guild.members.me;
  if (!me) return;
  if (config.botNickname && me.nickname !== config.botNickname) {
    await me.setNickname(config.botNickname).catch(() => undefined);
  }
}
