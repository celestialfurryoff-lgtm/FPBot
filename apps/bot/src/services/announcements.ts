import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type Client,
  type Message,
} from "discord.js";
import {
  ANNOUNCEMENT_LIMITS,
  isHexColor,
  type AnnouncementPayload,
} from "@mochi/shared";
import { hexToInt, truncate } from "../lib/ui.js";

export interface AnnouncementMessage {
  content: string | null;
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}

function safeUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function buildAnnouncement(payload: AnnouncementPayload): AnnouncementMessage {
  const color = isHexColor(payload.color) ? payload.color : "#F2A9C4";
  const embed = new EmbedBuilder().setColor(hexToInt(color));

  if (payload.title?.trim()) embed.setTitle(truncate(payload.title.trim(), ANNOUNCEMENT_LIMITS.title));
  if (payload.description?.trim()) {
    embed.setDescription(truncate(payload.description.trim(), ANNOUNCEMENT_LIMITS.description));
  }
  const image = safeUrl(payload.imageUrl);
  if (image) embed.setImage(image);
  const thumbnail = safeUrl(payload.thumbnailUrl);
  if (thumbnail) embed.setThumbnail(thumbnail);
  if (payload.author?.trim()) embed.setAuthor({ name: truncate(payload.author.trim(), ANNOUNCEMENT_LIMITS.author) });
  if (payload.footer?.trim()) {
    const icon = safeUrl(payload.footerIconUrl);
    embed.setFooter({
      text: truncate(payload.footer.trim(), ANNOUNCEMENT_LIMITS.footer),
      ...(icon ? { iconURL: icon } : {}),
    });
  }
  if (payload.timestamp) embed.setTimestamp(new Date());

  const fields = (payload.fields ?? [])
    .filter((field) => field.name?.trim() && field.value?.trim())
    .slice(0, ANNOUNCEMENT_LIMITS.fields)
    .map((field) => ({
      name: truncate(field.name.trim(), ANNOUNCEMENT_LIMITS.fieldName),
      value: truncate(field.value.trim(), ANNOUNCEMENT_LIMITS.fieldValue),
      inline: Boolean(field.inline),
    }));
  if (fields.length > 0) embed.addFields(fields);

  const buttons: ButtonBuilder[] = [];
  for (const button of (payload.buttons ?? []).slice(0, ANNOUNCEMENT_LIMITS.buttons)) {
    const url = safeUrl(button.url);
    if (!url || !button.label?.trim()) continue;
    const builder = new ButtonBuilder()
      .setLabel(truncate(button.label.trim(), ANNOUNCEMENT_LIMITS.buttonLabel))
      .setURL(url)
      .setStyle(ButtonStyle.Link);
    if (button.emoji?.trim()) {
      try {
        builder.setEmoji(button.emoji.trim());
      } catch {
        /* emoji invalide : on l'ignore */
      }
    }
    buttons.push(builder);
  }

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < buttons.length; i += 5) {
    components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons.slice(i, i + 5)));
  }

  let content: string | null = null;
  if (payload.mention === "everyone") content = "@everyone";
  if (payload.mention === "here") content = "@here";

  return { content, embeds: [embed], components: components.slice(0, 5) };
}

export interface AnnouncementTarget {
  client: Client;
  channelId: string;
  payload: AnnouncementPayload;
}

/** Envoie une annonce dans un salon. Lève une erreur explicite en cas d'échec. */
export async function sendAnnouncement(target: AnnouncementTarget): Promise<Message> {
  const channel = await target.client.channels.fetch(target.channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) {
    throw new Error("Salon introuvable ou non textuel.");
  }
  const message = buildAnnouncement(target.payload);
  return (channel as any).send({
    content: message.content,
    embeds: message.embeds,
    components: message.components,
    allowedMentions: { parse: target.payload.mention === "none" ? [] : ["everyone"] },
  }) as Promise<Message>;
}
