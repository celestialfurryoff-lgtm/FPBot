import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContextMenuCommandBuilder,
  EmbedBuilder,
  SlashCommandBuilder,
  ApplicationCommandType,
  MessageFlags,
  type ChatInputCommandInteraction,
  type UserContextMenuCommandInteraction,
} from "discord.js";
import { GAME_META, GAME_ORDER, type GameKey } from "@mochi/shared";
import type { BotContext } from "../types.js";
import { patpatCommand, runPatpat } from "./patpat.js";
import { musicCommands, handleMusicCommand } from "./music.js";
import { leaderboardCommand, runLeaderboard } from "./leaderboard.js";
import { baseEmbed, hexToInt } from "../lib/ui.js";

const DUELS: GameKey[] = ["chess", "connect4", "battleship"];
const MUSIC_COMMANDS = new Set(["join", "play", "pause", "next", "previous"]);

function gameCommand(key: GameKey): SlashCommandBuilder {
  const meta = GAME_META[key];
  const builder = new SlashCommandBuilder().setName(meta.command).setDescription(meta.description);
  if (DUELS.includes(key)) {
    builder.addUserOption((option) =>
      option.setName("adversaire").setDescription("La personne à défier").setRequired(true),
    );
  }
  return builder;
}

const pingCommand = new SlashCommandBuilder()
  .setName("ping")
  .setDescription("Vérifier que le bot est réveillé");

const gamesCommand = new SlashCommandBuilder()
  .setName("jeux")
  .setDescription("Voir les jeux disponibles sur ce serveur");

const cancelCommand = new SlashCommandBuilder()
  .setName("annuler")
  .setDescription("Annuler la partie en cours dans ce salon");

const helpCommand = new SlashCommandBuilder()
  .setName("aide")
  .setDescription("Un petit récapitulatif des commandes");

export const commandData = [
  pingCommand,
  patpatCommand,
  gamesCommand,
  cancelCommand,
  helpCommand,
  leaderboardCommand,
  ...musicCommands,
  ...GAME_ORDER.map((key) => gameCommand(key)),
];

export const contextCommandData = new ContextMenuCommandBuilder()
  .setName("Patpat")
  .setType(ApplicationCommandType.User);

const GAME_BY_COMMAND: Record<string, GameKey> = Object.fromEntries(
  GAME_ORDER.map((key) => [GAME_META[key].command, key]),
) as Record<string, GameKey>;

export async function handleCommand(
  interaction: ChatInputCommandInteraction,
  ctx: BotContext,
): Promise<void> {
  const { commandName } = interaction;

  if (commandName === "ping") {
    await interaction.reply({
      content: `Pong :3\n-# ${Math.max(1, Math.round(ctx.client.ws.ping))} ms`,
    });
    return;
  }

  if (commandName === "classement") {
    await runLeaderboard(interaction, ctx);
    return;
  }

  if (MUSIC_COMMANDS.has(commandName)) {
    await handleMusicCommand(interaction, ctx);
    return;
  }

  if (commandName === "patpat") {
    await runPatpat(interaction, ctx);
    return;
  }

  if (commandName === "annuler") {
    await ctx.manager.cancelInChannel(interaction);
    return;
  }

  if (commandName === "jeux") {
    const guildId = interaction.guildId;
    const settings = guildId ? ctx.getSettings(guildId) : ctx.manager.settingsFor(null);
    const config = guildId ? ctx.getConfig(guildId) : ctx.manager.configFor(null);
    const embed = baseEmbed(config, ctx.env.botName, "#9A86D8")
      .setTitle("🐾 Les jeux du salon")
      .setDescription(
        GAME_ORDER.map((key) => {
          const meta = GAME_META[key];
          const status = settings[key].enabled ? "✅" : "⏸️";
          return `${status} ${meta.emoji} **${meta.name}** · \`/${meta.command}\` — ${meta.players}\n> ${meta.description}`;
        }).join("\n\n"),
      )
      .setFooter({ text: "Chaque partie vit dans son salon, plusieurs peuvent tourner en même temps." });
    await interaction.reply({ embeds: [embed] });
    return;
  }

  if (commandName === "aide") {
    const config = interaction.guildId ? ctx.getConfig(interaction.guildId) : ctx.manager.configFor(null);
    const embed = baseEmbed(config, ctx.env.botName)
      .setTitle(`🐾 ${ctx.env.botName} — petit guide`)
      .setDescription(
        [
          "Je suis là pour les arrivées, les patpats, les jeux et les annonces du serveur.",
          "",
          "**Tout le monde**",
          "`/patpat` — un câlin animé, même en message privé",
          "`/jeux` — la liste des jeux et de leurs commandes",
          "`/classement` — le palmarès du serveur (global ou par jeu)",
          "`/join` · `/play` · `/pause` · `/next` · `/previous` — la musique",
          "`/annuler` — arrêter la partie du salon",
          "`/ping` — juste pour dire bonjour",
          "",
          "**Les admins** configurent tout depuis le dashboard : accueil, annonces, jeux, textes.",
        ].join("\n"),
      )
      .setColor(hexToInt(config.embedColor));

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setLabel("Ouvrir le dashboard")
        .setURL(ctx.env.dashboardUrl)
        .setStyle(ButtonStyle.Link),
    );
    await interaction.reply({ embeds: [embed], components: [row], flags: MessageFlags.Ephemeral });
    return;
  }

  const key = GAME_BY_COMMAND[commandName];
  if (key) {
    const opponent = DUELS.includes(key) ? interaction.options.getUser("adversaire") : null;
    await ctx.manager.start(interaction, key, opponent);
  }
}

export async function handleContextCommand(
  interaction: UserContextMenuCommandInteraction,
  ctx: BotContext,
): Promise<void> {
  if (interaction.commandName !== "Patpat") return;
  await runPatpat(interaction, ctx, interaction.targetUser);
}
