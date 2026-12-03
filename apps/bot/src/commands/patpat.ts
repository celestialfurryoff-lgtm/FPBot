import {
  AttachmentBuilder,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type ContextMenuCommandInteraction,
  type User,
} from "discord.js";
import { incrementPatpats, logEvent } from "@mochi/db";
import { formatPlaceholders, pickRandom } from "@mochi/shared";
import type { BotContext } from "../types.js";
import { renderPatpatGif } from "../patpat/render.js";
import { baseEmbed, truncate } from "../lib/ui.js";

export const patpatCommand = new SlashCommandBuilder()
  .setName("patpat")
  .setDescription("Faire un patpat tout doux à quelqu'un")
  .addUserOption((option) =>
    option.setName("membre").setDescription("La personne à câliner (toi par défaut)").setRequired(false),
  )
  .addStringOption((option) =>
    option.setName("message").setDescription("Un petit mot à joindre").setMaxLength(180).setRequired(false),
  );

const cooldowns = new Map<string, number>();

export async function runPatpat(
  interaction: ChatInputCommandInteraction | ContextMenuCommandInteraction,
  ctx: BotContext,
  override?: User,
): Promise<void> {
  const target =
    override ??
    (interaction.isChatInputCommand() ? interaction.options.getUser("membre") : null) ??
    interaction.user;
  const guildId = interaction.guildId;
  const config = guildId ? ctx.getConfig(guildId) : ctx.manager.configFor(null);

  const key = `${guildId ?? "dm"}:${interaction.user.id}`;
  const now = Date.now();
  const last = cooldowns.get(key) ?? 0;
  const cooldownMs = Math.max(0, config.patpatCooldownSeconds) * 1000;
  if (now - last < cooldownMs) {
    const seconds = Math.ceil((cooldownMs - (now - last)) / 1000);
    await interaction.reply({
      content: `Doucement, les pattes ont besoin d'une pause 🐾 (${seconds} s)`,
      ephemeral: true,
    });
    return;
  }
  cooldowns.set(key, now);

  await interaction.deferReply();

  let targetName = target.displayName ?? target.username;
  let avatarUrl = target.displayAvatarURL({ extension: "png", size: 256 });

  if (guildId) {
    const guild = interaction.guild;
    if (guild) {
      const member = await guild.members.fetch(target.id).catch(() => null);
      if (member) {
        targetName = member.displayName ?? member.user.username;
        avatarUrl = member.displayAvatarURL({ extension: "png", size: 256 });
      }
    }
  }

  const authorName = interaction.member && "displayName" in interaction.member
    ? (interaction.member.displayName as string)
    : interaction.user.displayName ?? interaction.user.username;

  const template: string = pickRandom<string>(
    config.patpatResponses.length > 0 ? config.patpatResponses : ["{author} fait un patpat à {target} 🐾"],
  );
  const text = formatPlaceholders(template, {
    author: authorName,
    target: targetName,
    user: `<@${target.id}>`,
    server: interaction.guild?.name ?? "les messages privés",
  });
  const custom = interaction.isChatInputCommand() ? interaction.options.getString("message") : null;
  const content = truncate(custom ? `${text}\n> ${custom}` : text, 1900);

  const gif = await renderPatpatGif(avatarUrl, {
    style: config.patpatStyle,
    speed: config.patpatSpeed,
    hearts: config.patpatHearts,
  });
  const file = new AttachmentBuilder(gif, { name: "patpat.gif" });
  const embed = baseEmbed(config, ctx.env.botName).setImage("attachment://patpat.gif");

  await interaction.editReply({ content, embeds: [embed], files: [file] });

  if (guildId) {
    incrementPatpats(
      ctx.db,
      guildId,
      { id: interaction.user.id, name: authorName },
      { id: target.id, name: targetName },
    );
    logEvent(ctx.db, "patpat", `${authorName} → ${targetName}`, guildId);
  }
}
