import { EmbedBuilder } from "discord.js";
import type { GuildConfig } from "@mochi/shared";

export function hexToInt(hex: string): number {
  const clean = hex.replace("#", "");
  return Number.parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16) || 0xf2a9c4;
}

/** Embed de base avec la couleur et la signature du serveur. */
export function baseEmbed(config: GuildConfig, botName: string, color?: string): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(hexToInt(color ?? config.embedColor));
  const footer = config.footerText?.trim();
  embed.setFooter({ text: footer ? `${botName} · ${footer}` : botName });
  return embed;
}

export function errorEmbed(message: string): EmbedBuilder {
  return new EmbedBuilder().setColor(0xd96a7a).setDescription(`🐾 ${message}`);
}

export function successEmbed(message: string): EmbedBuilder {
  return new EmbedBuilder().setColor(0x8fc7a8).setDescription(`🌿 ${message}`);
}

/** Coupe proprement un texte sans casser un mot si possible. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${space > max * 0.6 ? cut.slice(0, space) : cut}…`;
}

export function mention(userId: string): string {
  return `<@${userId}>`;
}

export function timestamp(ms: number): string {
  return `<t:${Math.floor(ms / 1000)}:R>`;
}

export const GAME_COLORS = {
  win: 0x8fc7a8,
  lose: 0xd96a7a,
  info: 0x9a86d8,
} as const;
