import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { getLeaderboard, perGameLeaderboard } from "@mochi/db";
import { GAME_META, GAME_ORDER, type GameKey } from "@mochi/shared";
import type { BotContext } from "../types.js";
import { baseEmbed } from "../lib/ui.js";

const MEDALS = ["🥇", "🥈", "🥉"];

export const leaderboardCommand = new SlashCommandBuilder()
  .setName("classement")
  .setDescription("Le palmarès du serveur, global ou pour un jeu")
  .addStringOption((option) =>
    option
      .setName("jeu")
      .setDescription("Voir un jeu en particulier")
      .setRequired(false)
      .addChoices(...GAME_ORDER.map((key) => ({ name: GAME_META[key].name, value: key }))),
  );

export async function runLeaderboard(
  interaction: ChatInputCommandInteraction,
  ctx: BotContext,
): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId) {
    await interaction.reply({ content: "Le classement vit dans le serveur 🐾", ephemeral: true });
    return;
  }
  const config = ctx.getConfig(guildId);
  const game = interaction.options.getString("jeu") as GameKey | null;

  if (game) {
    const meta = GAME_META[game];
    const board = perGameLeaderboard(ctx.db, guildId, 10).find((entry) => entry.gameKey === game);
    const lines = (board?.players ?? []).map(
      (player, index) =>
        `${MEDALS[index] ?? `${index + 1}.`} **${player.displayName}** — ${player.wins} victoire${player.wins > 1 ? "s" : ""} sur ${player.played}`,
    );
    const embed = baseEmbed(config, ctx.env.botName, meta.accent)
      .setTitle(`${meta.emoji} Palmarès ${meta.name}`)
      .setDescription(
        lines.length > 0
          ? `${board?.total ?? 0} partie${(board?.total ?? 0) > 1 ? "s" : ""} enregistrée${(board?.total ?? 0) > 1 ? "s" : ""}.\n\n${lines.join("\n")}`
          : `Aucune partie de ${meta.name} terminée pour l'instant. \`/${meta.command}\` t'attend 🐾`,
      );
    await interaction.reply({ embeds: [embed] });
    return;
  }

  const entries = getLeaderboard(ctx.db, guildId, 10);
  const boards = perGameLeaderboard(ctx.db, guildId, 1);
  const total = boards.reduce((sum, board) => sum + board.total, 0);
  const perGame = boards
    .map((board) => `${GAME_META[board.gameKey].emoji} ${GAME_META[board.gameKey].name} : ${board.total}`)
    .join(" · ");

  const embed = baseEmbed(config, ctx.env.botName, "#C79BD6")
    .setTitle("🏆 Classement du serveur")
    .setDescription(
      entries.length > 0
        ? [
            entries
              .map(
                (entry, index) =>
                  `${MEDALS[index] ?? `${index + 1}.`} **${entry.displayName ?? `Membre ${entry.userId.slice(-4)}`}** — ${entry.gamesWon} victoire${entry.gamesWon > 1 ? "s" : ""} / ${entry.gamesPlayed} parties`,
              )
              .join("\n"),
            perGame ? `\n**Par jeu** (${total} parties)\n${perGame}` : "",
            "\n-# `/classement jeu:<nom>` pour le détail d'un jeu",
          ]
            .filter(Boolean)
            .join("\n")
        : "Aucune partie terminée pour l'instant. `/jeux` pour lancer la première 🐾",
    );

  await interaction.reply({ embeds: [embed] });
}
