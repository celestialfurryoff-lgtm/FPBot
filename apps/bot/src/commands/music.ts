import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type GuildMember,
  type VoiceBasedChannel,
} from "discord.js";
import { getMusicSettings, logEvent } from "@mochi/db";
import type { MusicStatus } from "@mochi/shared";
import type { BotContext } from "../types.js";
import { baseEmbed } from "../lib/ui.js";
import { joinVoice, playbackStatus, play, previous, skip, togglePause } from "../services/music.js";

export const joinCommand = new SlashCommandBuilder()
  .setName("join")
  .setDescription("Rejoindre ton salon vocal");

export const playCommand = new SlashCommandBuilder()
  .setName("play")
  .setDescription("Chercher et jouer une video depuis YouTube (Videos et Musiques)")
  .addStringOption((option) =>
    option
      .setName("recherche")
      .setDescription("Titre, artiste ou lien YouTube")
      .setRequired(true)
      .setMaxLength(200),
  );

export const pauseCommand = new SlashCommandBuilder()
  .setName("pause")
  .setDescription("Mettre la musique en pause ou la reprendre");

export const nextCommand = new SlashCommandBuilder()
  .setName("next")
  .setDescription("Passer à la musique suivante");

export const previousCommand = new SlashCommandBuilder()
  .setName("previous")
  .setDescription("Revenir à la musique précédente");

export const musicCommands = [
  joinCommand,
  playCommand,
  pauseCommand,
  nextCommand,
  previousCommand,
];

const MUSIC_LABELS: Record<MusicStatus, string> = {
  found: "Trouvée telle quelle",
  adapted: "Adaptée (aucun nom exact)",
  not_found: "Non trouvée",
};

function memberChannel(interaction: ChatInputCommandInteraction): VoiceBasedChannel | null {
  const member = interaction.member as GuildMember | null;
  // `interaction.member` peut être la version brute de l'API (sans `voice`)
  // quand le membre n'est pas en cache : on retombe sur les états vocaux du serveur.
  return member?.voice?.channel ?? interaction.guild?.voiceStates.cache.get(interaction.user.id)?.channel ?? null;
}

function requester(interaction: ChatInputCommandInteraction): { id: string; name: string } {
  const member = interaction.member as GuildMember | null;
  return {
    id: interaction.user.id,
    name: (member?.displayName ?? interaction.user.displayName ?? interaction.user.username).slice(0, 40),
  };
}

export async function handleMusicCommand(
  interaction: ChatInputCommandInteraction,
  ctx: BotContext,
): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId) {
    await interaction.reply({ content: "La musique vit dans le serveur, pas en message privé 🎧", ephemeral: true });
    return;
  }
  const settings = getMusicSettings(ctx.db, guildId);
  if (!settings.enabled) {
    await interaction.reply({
      content: "La musique est en pause sur ce serveur. Un admin peut la réactiver depuis le dashboard 🎧",
      ephemeral: true,
    });
    return;
  }
  const config = ctx.getConfig(guildId);
  const channel = memberChannel(interaction);

  if (interaction.commandName === "join") {
    if (!channel) {
      await interaction.reply({ content: "Rejoins d'abord un salon vocal 🎧", ephemeral: true });
      return;
    }
    await interaction.deferReply({ ephemeral: true });
    try {
      await joinVoice(ctx, channel);
      await interaction.editReply({ content: `Je suis dans <#${channel.id}> 🎧` });
    } catch (error) {
      await interaction.editReply({
        content: `Impossible de rejoindre le vocal : ${(error as Error).message}`,
      });
    }
    return;
  }

  if (interaction.commandName === "play") {
    const query = interaction.options.getString("recherche", true).trim();
    if (!channel) {
      await interaction.reply({ content: "Rejoins d'abord un salon vocal 🎧", ephemeral: true });
      return;
    }
    await interaction.deferReply();
    let outcome;
    try {
      outcome = await play(ctx, channel, query, requester(interaction));
    } catch (error) {
      await interaction.editReply({
        embeds: [
          baseEmbed(config, ctx.env.botName, "#D97B8B").setDescription(
            `Je n'ai pas pu lancer la musique : ${(error as Error).message}`,
          ),
        ],
      });
      return;
    }

    const color = outcome.status === "not_found" ? "#D97B8B" : outcome.status === "adapted" ? "#E9A66B" : "#8FC7A8";
    const lines = [
      outcome.status === "not_found"
        ? `Rien trouvé pour **${query}** 🐾`
        : outcome.queued
          ? `Ajouté à la file : **${outcome.title}**`
          : `C'est parti : **${outcome.title}**`,
      outcome.url && outcome.status !== "not_found" ? outcome.url : "",
      `Recherche : *${MUSIC_LABELS[outcome.status]}*`,
      outcome.detail ? `-# ${outcome.detail.slice(0, 180)}` : "",
    ].filter(Boolean);

    await interaction.editReply({
      embeds: [baseEmbed(config, ctx.env.botName, color).setDescription(lines.join("\n"))],
    });
    logEvent(
      ctx.db,
      "music",
      `${requester(interaction).name} → « ${query} » (${MUSIC_LABELS[outcome.status]})`,
      guildId,
    );
    return;
  }

  if (interaction.commandName === "pause") {
    const state = togglePause(ctx, guildId);
    if (state === "idle") {
      await interaction.reply({ content: "Je ne joue rien pour l'instant 🎧", ephemeral: true });
      return;
    }
    await interaction.reply({
      content: state === "paused" ? "⏸️ En pause. `/pause` pour reprendre." : "▶️ Ça repart !",
    });
    return;
  }

  if (interaction.commandName === "next") {
    if (!playbackStatus(guildId).connected) {
      await interaction.reply({ content: "Je ne suis dans aucun salon vocal 🎧", ephemeral: true });
      return;
    }
    if (!skip(ctx, guildId)) {
      await interaction.reply({ content: "La file est vide, je m'arrête là 🎧" });
      return;
    }
    await interaction.reply({ content: "⏭️ Piste suivante" });
    return;
  }

  if (interaction.commandName === "previous") {
    if (!previous(ctx, guildId)) {
      await interaction.reply({ content: "Pas de musique précédente dans l'historique 🎧", ephemeral: true });
      return;
    }
    await interaction.reply({ content: "⏮️ On revient en arrière" });
  }
}

