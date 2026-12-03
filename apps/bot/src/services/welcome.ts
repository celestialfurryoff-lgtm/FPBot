import { AttachmentBuilder, type Client, type Guild, type GuildMember } from "discord.js";
import type { DB } from "@mochi/db";
import { getConfig, logEvent } from "@mochi/db";
import { formatPlaceholders, type GuildConfig } from "@mochi/shared";
import { renderPatpatGif } from "../patpat/render.js";
import { baseEmbed, truncate } from "../lib/ui.js";
import type { BotEnv } from "../config.js";

export interface WelcomeUser {
  id: string;
  name: string;
  avatarUrl: string;
}

async function patpatAttachment(
  user: WelcomeUser,
  config: GuildConfig,
): Promise<AttachmentBuilder> {
  const buffer = await renderPatpatGif(user.avatarUrl, {
    style: config.patpatStyle,
    speed: config.patpatSpeed,
    hearts: config.patpatHearts,
  });
  return new AttachmentBuilder(buffer, { name: "patpat.gif" });
}

function welcomeContent(
  config: GuildConfig,
  guild: Guild,
  user: WelcomeUser,
): string {
  return truncate(
    formatPlaceholders(config.welcomeMessage, {
      user: `<@${user.id}>`,
      username: user.name,
      server: guild.name,
      count: guild.memberCount,
    }),
    1900,
  );
}

export interface WelcomeOptions {
  channelId?: string | null;
  member?: GuildMember | null;
}

/**
 * Envoie le message de bienvenue (et éventuellement le MP) avec l'animation
 * patpat personnalisée. Renvoie l'identifiant du message envoyé dans le salon.
 */
export async function sendWelcome(
  client: Client,
  db: DB,
  env: BotEnv,
  guild: Guild,
  config: GuildConfig,
  user: WelcomeUser,
  options: WelcomeOptions = {},
): Promise<string | null> {
  const channelId = options.channelId ?? config.welcomeChannelId;
  let sentId: string | null = null;

  if (channelId) {
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (channel && channel.isTextBased() && "send" in channel) {
      const attachment = await patpatAttachment(user, config);
      const embed = baseEmbed(config, env.botName)
        .setDescription(`Une petite caresse pour ton arrivée 🐾`)
        .setImage("attachment://patpat.gif");
      const message = await (channel as any).send({
        content: welcomeContent(config, guild, user),
        embeds: [embed],
        files: [attachment],
        allowedMentions: { users: [user.id] },
      });
      sentId = message.id;
    }
  }

  if (config.welcomeDm && options.member) {
    try {
      const attachment = await patpatAttachment(user, config);
      await options.member.send({
        content: welcomeContent(config, guild, user),
        embeds: [
          baseEmbed(config, env.botName)
            .setDescription("Comme ça, tu as aussi un patpat en privé 🐾")
            .setImage("attachment://patpat.gif"),
        ],
        files: [attachment],
      });
    } catch {
      /* MP fermés : on ne bloque pas l'accueil */
    }
  }

  logEvent(db, "welcome", `Bienvenue à ${user.name}`, guild.id);
  return sentId;
}

export async function welcomeNewMember(
  client: Client,
  db: DB,
  env: BotEnv,
  member: GuildMember,
): Promise<void> {
  if (member.user.bot) return;
  const config = getConfig(db, member.guild.id);
  if (!config.welcomeEnabled) return;
  await sendWelcome(
    client,
    db,
    env,
    member.guild,
    config,
    {
      id: member.id,
      name: member.displayName ?? member.user.username,
      avatarUrl: member.displayAvatarURL({ extension: "png", size: 256 }),
    },
    { member },
  ).catch((error) => {
    console.error("[welcome]", error);
    logEvent(db, "bot.error", `Accueil impossible : ${(error as Error).message}`, member.guild.id);
  });
}
