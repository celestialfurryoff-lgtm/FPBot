import { randomUUID } from "node:crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ChatInputCommandInteraction,
  type Client,
  type ComponentType,
  type Interaction,
  type ModalSubmitInteraction,
  type User,
} from "discord.js";
import {
  deleteActiveGame,
  findChannelGame,
  getActiveGame,
  getConfig,
  getGameSettings,
  logEvent,
  recordGameResult,
  saveActiveGame,
  type ActiveGameRow,
  type DB,
  type PlayerSnapshot,
} from "@mochi/db";
import {
  DEFAULT_CONFIG,
  GAME_DEFAULTS,
  GAME_META,
  defaultGameSettings,
  type GameKey,
  type GameSetting,
  type GuildConfig,
} from "@mochi/shared";
import type { BotEnv } from "../config.js";
import type { GameEnv, GameRecord, GameResult } from "./types.js";
import { MODULES } from "./registry.js";
import { baseEmbed, hexToInt } from "../lib/ui.js";
import { formatDuration } from "./helpers.js";

type AnyComponentInteraction = Interaction & {
  customId: string;
  user: User;
  message: import("discord.js").Message;
  values?: string[];
};

/** Actions qui ouvrent un modal : elles ne doivent pas être acquittées avant. */
const MODAL_ACTIONS = new Set(["guess", "open"]);

function snapshot(user: User): PlayerSnapshot {
  return { id: user.id, name: user.displayName ?? user.username };
}

function toRecord(row: ActiveGameRow): GameRecord {
  return { ...row, state: row.state };
}

export class GameManager {
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly client: Client,
    private readonly db: DB,
    private readonly env: BotEnv,
  ) {}

  configFor(guildId: string | null): GuildConfig {
    if (guildId) return getConfig(this.db, guildId);
    return { guildId: "dm", ...DEFAULT_CONFIG, updatedAt: new Date().toISOString() };
  }

  settingsFor(guildId: string | null): Record<GameKey, GameSetting> {
    return guildId ? getGameSettings(this.db, guildId) : defaultGameSettings();
  }

  private settingFor(guildId: string | null, key: GameKey): GameSetting {
    return this.settingsFor(guildId)[key] ?? GAME_DEFAULTS[key];
  }

  private envFor(game: GameRecord, setting?: GameSetting): GameEnv {
    return {
      game,
      config: this.configFor(game.guild_id),
      setting: setting ?? this.settingFor(game.guild_id, game.game_key),
      manager: this,
      botName: this.env.botName,
      env: this.env,
    };
  }

  /* ───────────────────────────── démarrage ──────────────────────────── */

  async start(interaction: ChatInputCommandInteraction, key: GameKey, opponent?: User | null): Promise<void> {
    const meta = GAME_META[key];
    const guildId = interaction.guildId;
    let setting: GameSetting;
    try {
      setting = this.settingFor(guildId, key);
    } catch {
      setting = GAME_DEFAULTS[key];
    }

    if (!setting.enabled) {
      await interaction.reply({
        content: `🐾 **${meta.name}** est en pause sur ce serveur. Un Admin peut le réactiver depuis le dashboard.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (interaction.channelId) {
      const existing = findChannelGame(this.db, interaction.channelId);
      if (existing) {
        await interaction.reply({
          content: `Il y a déjà une partie en cours ici (${GAME_META[existing.game_key].name}). Termine-la ou utilise \`/annuler\`.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
    }

    const host = snapshot(interaction.user);
    const players: PlayerSnapshot[] = [host];
    let awaitingInvite = false;

    if (meta.mode === "duel") {
      if (!opponent) {
        await interaction.reply({ content: "Il manque un adversaire 🐾", flags: MessageFlags.Ephemeral });
        return;
      }
      if (opponent.bot) {
        await interaction.reply({ content: "Les bots ont déjà bien assez de travail 🐾", flags: MessageFlags.Ephemeral });
        return;
      }
      if (opponent.id === interaction.user.id) {
        await interaction.reply({
          content: "Te défier toi-même, c'est ambitieux… mais choisis quelqu'un d'autre 🐾",
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      players.push(snapshot(opponent));
      awaitingInvite = true;
    }

    const now = Date.now();
    const game: GameRecord = {
      id: randomUUID(),
      guild_id: guildId,
      channel_id: interaction.channelId,
      message_id: null,
      game_key: key,
      host_id: interaction.user.id,
      players,
      state: {},
      status: awaitingInvite ? "pending" : "active",
      turn_user_id: null,
      turn_deadline: null,
      created_at: now,
      updated_at: now,
    };

    if (awaitingInvite) {
      game.turn_deadline = now + 120_000;
      saveActiveGame(this.db, game);
      const config = this.configFor(guildId);
      const embed = baseEmbed(config, this.env.botName, meta.accent)
        .setTitle(`${meta.emoji} ${meta.name} — une invitation`)
        .setDescription(
          `${host.name} défie ${opponent!} !\n\n` +
            `*${meta.description}*\n\n` +
            `${opponent!} a deux minutes pour accepter. Pas de pression, juste une patte tendue 🐾`,
        );
      const icons: Record<GameKey, string> = {
        chess: "♟️",
        connect4: "🔴",
        battleship: "🚢",
        mastermind: "🎨",
        memory: "🃏",
        wordle: "🔤",
        quiz: "🧠",
        petitbac: "✍️",
      };
      const components = [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`mg:${game.id}:accept`)
            .setLabel("J'accepte")
            .setEmoji(icons[key])
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`mg:${game.id}:decline`)
            .setLabel("Pas maintenant")
            .setStyle(ButtonStyle.Secondary),
        ),
      ];
      const message = await interaction.reply({ embeds: [embed], components, fetchReply: true });
      game.message_id = message.id;
      saveActiveGame(this.db, game);
      this.schedule(game);
      return;
    }

    try {
      MODULES[key].init(game, setting);
    } catch (error) {
      console.error("[games] init", error);
      await interaction.reply({ content: "La partie n'a pas pu démarrer 🐾", flags: MessageFlags.Ephemeral });
      return;
    }
    saveActiveGame(this.db, game);
    const render = MODULES[key].render(this.envFor(game, setting));
    const message = await interaction.reply({
      embeds: render.embeds,
      components: render.components,
      content: render.content,
      fetchReply: true,
    });
    game.message_id = message.id;
    saveActiveGame(this.db, game);
    this.schedule(game);
  }

  /* ─────────────────────────── interaction ──────────────────────────── */

  async handleComponent(interaction: import("discord.js").ButtonInteraction | import("discord.js").AnySelectMenuInteraction): Promise<void> {
    const parsed = this.parse(interaction.customId);
    if (!parsed) return;
    const [gameId, action, ...args] = parsed;

    const row = getActiveGame(this.db, gameId);
    if (!row) {
      await interaction.reply({
        content: "Cette partie n'existe plus. Lance-en une nouvelle avec `/jeux` 🐾",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const game = toRecord(row);
    const module = MODULES[game.game_key];

    if (game.status === "finished") {
      await interaction.reply({ content: "Cette partie est déjà terminée 🐾", flags: MessageFlags.Ephemeral });
      return;
    }

    if (!MODAL_ACTIONS.has(action)) {
      await interaction.deferUpdate().catch(() => undefined);
    }

    if (action === "accept") {
      if (game.status !== "pending" || interaction.user.id !== game.players[1]?.id) {
        await interaction.followUp({ content: "Cette invitation n'est pas pour toi 🐾", flags: MessageFlags.Ephemeral });
        return;
      }
      game.status = "active";
      game.turn_deadline = null;
      module.init(game, this.settingFor(game.guild_id, game.game_key));
      await this.saveAndRender(game);
      return;
    }

    if (action === "decline") {
      if (game.status !== "pending") return;
      if (!game.players.some((p) => p.id === interaction.user.id)) {
        await interaction.followUp({ content: "Cette invitation n'est pas pour toi 🐾", flags: MessageFlags.Ephemeral });
        return;
      }
      this.clearTimer(game.id);
      await this.editRaw(
        game,
        new EmbedBuilder()
          .setColor(hexToInt(this.configFor(game.guild_id).embedColor))
          .setDescription("Invitation déclinée. Une prochaine fois, peut-être 🐾"),
      );
      deleteActiveGame(this.db, game.id);
      logEvent(this.db, "game", `Invitation ${GAME_META[game.game_key].name} déclinée`, game.guild_id);
      return;
    }

    try {
      const result = await module.handle(this.envFor(game), interaction, action, args);
      if (result?.finished) await this.finish(game, result);
      else await this.saveAndRender(game);
    } catch (error) {
      console.error("[games] action", action, error);
      if (interaction.deferred || interaction.replied) {
        await interaction
          .followUp({
            content: "Petit bug de patte… réessaie dans un instant.",
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => undefined);
      } else {
        await interaction
          .reply({
            content: "Petit bug de patte… réessaie dans un instant.",
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => undefined);
      }
    }
  }

  async handleModal(interaction: ModalSubmitInteraction): Promise<void> {
    const parsed = this.parse(interaction.customId);
    if (!parsed) return;
    const [gameId, action, ...args] = parsed;
    const row = getActiveGame(this.db, gameId);
    if (!row) {
      await interaction.reply({ content: "Cette partie n'existe plus 🐾", flags: MessageFlags.Ephemeral });
      return;
    }
    const game = toRecord(row);
    const module = MODULES[game.game_key];
    if (game.status !== "active") {
      await interaction.reply({ content: "Cette partie est terminée 🐾", flags: MessageFlags.Ephemeral });
      return;
    }

    await interaction.deferUpdate().catch(() => undefined);
    try {
      const result = module.handleModal
        ? await module.handleModal(this.envFor(game), interaction, action, args)
        : undefined;
      if (result?.finished) await this.finish(game, result);
      else await this.saveAndRender(game);
    } catch (error) {
      console.error("[games] modal", action, error);
      await interaction
        .followUp({ content: "Impossible de lire ta réponse 🐾 Réessaie.", flags: MessageFlags.Ephemeral })
        .catch(() => undefined);
    }
  }

  /* ───────────────────────────── annulation ─────────────────────────── */

  async cancelInChannel(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.channelId) {
      await interaction.reply({ content: "Commande utilisable seulement dans un salon 🐾", flags: MessageFlags.Ephemeral });
      return;
    }
    const row = findChannelGame(this.db, interaction.channelId);
    if (!row) {
      await interaction.reply({ content: "Aucune partie en cours dans ce salon 🐾", flags: MessageFlags.Ephemeral });
      return;
    }
    const game = toRecord(row);
    const canCancel =
      game.players.some((p) => p.id === interaction.user.id) ||
      interaction.memberPermissions?.has("ManageGuild") === true;
    if (!canCancel) {
      await interaction.reply({
        content: "Seuls les joueurs de cette partie (ou un admin) peuvent l'annuler 🐾",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    this.clearTimer(game.id);
    deleteActiveGame(this.db, game.id);
    const config = this.configFor(game.guild_id);
    const embed = baseEmbed(config, this.env.botName)
      .setColor(0xb8a9a0)
      .setDescription(`Partie de **${GAME_META[game.game_key].name}** annulée. Remballez les pions 🐾`);
    await this.editRaw(game, embed);
    logEvent(this.db, "game", `Partie ${GAME_META[game.game_key].name} annulée`, game.guild_id);
    await interaction.reply({ content: "Partie annulée 🐾", flags: MessageFlags.Ephemeral });
  }

  /* ───────────────────────────── rendu/état ─────────────────────────── */

  async saveAndRender(game: GameRecord): Promise<void> {
    game.updated_at = Date.now();
    // Les jeux solo n'ont pas de chrono : un timer sans tour suivant boucle indéfiniment.
    if (
      game.status === "active" &&
      game.players.length > 1 &&
      !game.turn_deadline &&
      game.turn_user_id
    ) {
      const seconds = this.settingFor(game.guild_id, game.game_key).turnSeconds;
      if (seconds > 0) game.turn_deadline = Date.now() + seconds * 1000;
    }
    saveActiveGame(this.db, game);
    const module = MODULES[game.game_key];
    const render = module.render(this.envFor(game));
    await this.editMessage(game, render);
    this.schedule(game);
  }

  /** Programme un rafraîchissement (révélations différées, transitions). */
  refresh(game: GameRecord, delayMs: number): void {
    setTimeout(() => {
      void (async () => {
        const row = getActiveGame(this.db, game.id);
        if (!row || row.status === "finished") return;
        const fresh = toRecord(row);
        MODULES[fresh.game_key].onRefresh?.(this.envFor(fresh));
        await this.saveAndRender(fresh);
      })();
    }, Math.max(50, delayMs));
  }

  private schedule(game: GameRecord): void {
    this.clearTimer(game.id);
    if (game.status === "finished" || !game.turn_deadline) return;
    const delay = game.turn_deadline - Date.now();
    if (delay > 60 * 60 * 1000) return;
    const timer = setTimeout(() => {
      this.timers.delete(game.id);
      void this.handleTimeout(game.id);
    }, Math.max(100, delay + 150));
    this.timers.set(game.id, timer);
  }

  private clearTimer(gameId: string): void {
    const timer = this.timers.get(gameId);
    if (timer) clearTimeout(timer);
    this.timers.delete(gameId);
  }

  private async handleTimeout(gameId: string): Promise<void> {
    const row = getActiveGame(this.db, gameId);
    if (!row || row.status === "finished") return;
    const game = toRecord(row);
    if (game.turn_deadline && game.turn_deadline > Date.now() + 500) {
      this.schedule(game);
      return;
    }

    if (game.status === "pending") {
      deleteActiveGame(this.db, game.id);
      await this.editRaw(
        game,
        new EmbedBuilder()
          .setColor(hexToInt(this.configFor(game.guild_id).embedColor))
          .setDescription("L'invitation a expiré. On remet ça quand tu veux 🐾"),
      );
      return;
    }

    const module = MODULES[game.game_key];

    // Un joueur seul : les jeux à phases (onTimeout) continuent leur déroulé
    // automatique, les duels n'ont pas de tour à faire expirer.
    if (game.players.length <= 1 && !module.onTimeout) {
      game.turn_deadline = null;
      await this.saveAndRender(game);
      return;
    }

    try {
      if (module.onTimeout) {
        const result = await module.onTimeout(this.envFor(game));
        if (result?.finished) {
          await this.finish(game, result);
          return;
        }
      } else if (game.turn_user_id && game.players.length > 1) {
        const loser = game.turn_user_id;
        const winner = game.players.find((p) => p.id !== loser);
        game.state.outcome = `<@${loser}> n'a pas joué à temps. <@${winner?.id}> gagne 🐾`;
        await this.finish(game, {
          finished: true,
          winnerIds: winner ? [winner.id] : [],
          outcome: "Temps écoulé",
          detail: "Le joueur n'a pas joué à temps.",
        });
        return;
      }
      await this.saveAndRender(game);
    } catch (error) {
      console.error("[games] timeout", error);
    }
  }

  /* ───────────────────────────── fin de partie ──────────────────────── */

  async finish(game: GameRecord, result: GameResult): Promise<void> {
    this.clearTimer(game.id);
    game.status = "finished";
    game.turn_user_id = null;
    game.turn_deadline = null;
    game.state.finishedAt = Date.now();
    game.state.outcome = game.state.outcome ?? result.outcome ?? "Partie terminée";
    game.updated_at = Date.now();

    const render = MODULES[game.game_key].render(this.envFor(game));
    await this.editMessage(game, { ...render, components: [] });

    const duration = Math.max(0, (Date.now() - game.created_at) / 1000);
    if (game.guild_id && game.players.length > 0) {
      recordGameResult(this.db, {
        guildId: game.guild_id,
        gameKey: game.game_key,
        channelId: game.channel_id,
        players: game.players,
        winnerIds: result.winnerIds ?? [],
        outcome: result.outcome ?? "Partie terminée",
        detail: result.detail ?? null,
        durationSeconds: duration,
        quizPoints: result.quizPoints,
      });
    }
    logEvent(
      this.db,
      "game",
      `${GAME_META[game.game_key].name} — ${result.outcome ?? "terminé"} (${formatDuration(duration)})`,
      game.guild_id,
    );
    deleteActiveGame(this.db, game.id);
  }

  /* ─────────────────────────────── outils ───────────────────────────── */

  private parse(customId: string): [string, string, ...string[]] | null {
    const parts = customId.split(":");
    if (parts[0] !== "mg" || parts.length < 3) return null;
    return [parts[1]!, parts[2]!, ...parts.slice(3)];
  }

  private async editMessage(game: GameRecord, render: { embeds: EmbedBuilder[]; components: any[]; content?: string }): Promise<void> {
    if (!game.channel_id || !game.message_id) return;
    try {
      const channel = await this.client.channels.fetch(game.channel_id);
      if (!channel || !channel.isTextBased()) return;
      const textChannel = channel as typeof channel & {
        messages: { fetch: (id: string) => Promise<import("discord.js").Message> };
      };
      if (!textChannel.messages) return;
      const message = await textChannel.messages.fetch(game.message_id);
      await message.edit({
        content: render.content ?? null,
        embeds: render.embeds,
        components: render.components,
      });
    } catch (error) {
      console.warn("[games] message edit failed", (error as Error).message);
    }
  }

  private async editRaw(game: GameRecord, embed: EmbedBuilder): Promise<void> {
    if (!game.channel_id || !game.message_id) return;
    try {
      const channel = await this.client.channels.fetch(game.channel_id);
      if (!channel || !channel.isTextBased() || !("messages" in channel)) return;
      const message = await channel.messages.fetch(game.message_id);
      await message.edit({ embeds: [embed], components: [] });
    } catch {
      /* message supprimé : rien à faire */
    }
  }
}
