import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  GuildScheduledEventStatus,
  type Client,
  type GuildScheduledEvent,
  type PartialGuildScheduledEvent,
} from "discord.js";
import { getConfig, logEvent, type DB } from "@mochi/db";
import { formatPlaceholders, type GuildConfig } from "@mochi/shared";
import { hexToInt, truncate } from "../lib/ui.js";
import type { BotEnv } from "../config.js";

type EventKind = "create" | "update" | "start" | "delete";
type EventLike = GuildScheduledEvent | PartialGuildScheduledEvent;

function eventChannelId(config: GuildConfig): string | null {
  return config.eventChannelId ?? config.announcementsChannelId;
}

function eventDate(event: EventLike): string {
  if (!event.scheduledStartAt) return "date à confirmer";
  return `<t:${Math.floor(event.scheduledStartAt.getTime() / 1000)}:F>`;
}

function eventName(event: EventLike): string {
  return event.name ?? "Événement";
}

export async function announceScheduledEvent(
  client: Client,
  db: DB,
  env: BotEnv,
  event: EventLike,
  kind: EventKind,
): Promise<void> {
  const guild = event.guild;
  if (!guild) return;
  const config = getConfig(db, guild.id);
  if (!config.eventsEnabled) return;
  const channelId = eventChannelId(config);
  if (!channelId) return;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) return;

  const name = eventName(event);
  const date = eventDate(event);
  const content = truncate(
    formatPlaceholders(config.eventMessage, {
      event: name,
      date,
      link: event.url ?? "",
      server: guild.name,
    }),
    1900,
  );

  const titles: Record<EventKind, string> = {
    create: "📅 Nouvel événement",
    update: "✏️ Événement mis à jour",
    start: "▶️ C'est maintenant !",
    delete: "🗑️ Événement annulé",
  };

  const embed = new EmbedBuilder()
    .setColor(hexToInt(config.embedColor))
    .setTitle(`${titles[kind]} · ${name}`)
    .setDescription(event.description ? truncate(event.description, 3800) : null)
    .setFooter({ text: config.footerText ? `${env.botName} · ${config.footerText}` : env.botName });

  if (event.scheduledStartAt) embed.addFields({ name: "Quand", value: date, inline: true });
  if (event.entityMetadata?.location) {
    embed.addFields({ name: "Où", value: truncate(event.entityMetadata.location, 200), inline: true });
  }
  const cover = event.coverImageURL?.();
  if (cover) embed.setImage(cover);
  if (kind === "start") embed.setColor(0x8fc7a8);

  const components = [];
  if (kind !== "delete" && event.url) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setLabel("Voir l'événement").setURL(event.url).setStyle(ButtonStyle.Link),
      ),
    );
  }

  try {
    await (channel as any).send({
      content: kind === "delete" ? `${content}\nL'événement a été annulé.` : content,
      embeds: [embed],
      components,
    });
    logEvent(db, "event", `${titles[kind]} — ${name}`, guild.id);
  } catch (error) {
    logEvent(db, "bot.error", `Annonce d'événement impossible : ${(error as Error).message}`, guild.id);
  }
}

export function eventChanged(oldEvent: EventLike | null, newEvent: EventLike): boolean {
  if (!oldEvent) return true;
  const changed =
    oldEvent.name !== newEvent.name ||
    oldEvent.description !== newEvent.description ||
    oldEvent.scheduledStartAt?.getTime() !== newEvent.scheduledStartAt?.getTime() ||
    oldEvent.scheduledEndAt?.getTime() !== newEvent.scheduledEndAt?.getTime() ||
    oldEvent.entityMetadata?.location !== newEvent.entityMetadata?.location ||
    oldEvent.status !== newEvent.status;
  if (newEvent.status === GuildScheduledEventStatus.Active && oldEvent.status !== GuildScheduledEventStatus.Active) {
    return true;
  }
  return changed;
}
