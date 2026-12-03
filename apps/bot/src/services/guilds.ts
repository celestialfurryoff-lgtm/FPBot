import { ChannelType, type Client, type Guild } from "discord.js";
import { ensureGuild, getConfig, logEvent, replaceChannels, type DB } from "@mochi/db";

const TEXT_CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum];

function channelTypeAllowed(type: ChannelType): boolean {
  return TEXT_CHANNEL_TYPES.includes(type);
}

export async function syncGuild(client: Client, db: DB, guild: Guild, log = true): Promise<void> {
  ensureGuild(db, {
    id: guild.id,
    name: guild.name,
    icon: guild.icon,
    ownerId: guild.ownerId,
    memberCount: guild.memberCount,
  });

  try {
    const channels = await guild.channels.fetch();
    replaceChannels(
      db,
      guild.id,
      [...channels.values()]
        .filter((channel) => channel && channelTypeAllowed(channel.type))
        .map((channel) => ({
          id: channel!.id,
          name: channel!.name,
          type: channel!.type,
          position: "rawPosition" in channel! ? Number(channel!.rawPosition) : 0,
          parentId: channel!.parentId,
        })),
    );
  } catch (error) {
    console.warn(`[guilds] salons de ${guild.name} non synchronisés`, (error as Error).message);
  }

  if (log) logEvent(db, "guild", `Serveur synchronisé : ${guild.name}`, guild.id);
  void client;
  void getConfig;
}

export async function syncConfiguredGuild(
  client: Client,
  db: DB,
  guildId: string,
): Promise<Guild | null> {
  const guild =
    client.guilds.cache.get(guildId) ??
    (await client.guilds.fetch(guildId).catch(() => null));
  if (!guild) return null;
  await syncGuild(client, db, guild, false);
  return guild;
}
