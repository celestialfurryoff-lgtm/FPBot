import { ButtonBuilder, ButtonStyle } from "discord.js";
import type { GameModule } from "./types.js";
import { buttonRow, combine, gameButton, pick, setTurn, shuffle } from "./helpers.js";
import { baseEmbed } from "../lib/ui.js";

const POOL = ["🦊", "🐼", "🐸", "🐙", "🦄", "🐝", "🌸", "🍓", "🦋", "🍄", "🐧", "🐳"];

interface Card {
  emoji: string;
  matched: boolean;
}

export const memory: GameModule = {
  key: "memory",

  init(game, setting) {
    const pairs = Math.min(8, Math.max(4, Number(setting.options.pairs ?? 8)));
    const chosen = shuffle(POOL).slice(0, pairs);
    const deck = shuffle([...chosen, ...chosen]).map((emoji) => ({ emoji, matched: false }));
    game.state = { deck, revealed: [], moves: 0, mismatch: false, startedAt: Date.now(), outcome: null };
    setTurn(game, game.host_id, 0);
  },

  render(env) {
    const { game } = env;
    const state = game.state;
    const deck = state.deck as Card[];
    const matched = deck.filter((card) => card.matched).length;
    const finished = game.status === "finished";
    const seconds = Math.round((Date.now() - Number(state.startedAt ?? Date.now())) / 1000);
    const pairs = deck.length / 2;

    const embed = baseEmbed(env.config, env.botName, "#8FC7A8")
      .setTitle(finished ? "🃏 Memory — terminé" : "🃏 Memory")
      .setDescription(
        [
          `Retrouve les **${pairs} paires** cachées. ${finished ? "" : "Deux cartes ratées se retournent après un petit instant 🐾"}`,
          finished
            ? `**${state.outcome ?? "Terminé"}** — ${matched / 2} paires en ${state.moves} tentatives (${seconds} s).`
            : `Paires trouvées : **${matched / 2}/${pairs}** · Tentatives : **${state.moves}**`,
        ].join("\n\n"),
      );

    const components = [];
    if (!finished) {
      const rows = [];
      for (let row = 0; row < 4; row++) {
        const buttons = [];
        for (let col = 0; col < 4; col++) {
          const index = row * 4 + col;
          const card = deck[index];
          if (!card) continue;
          const revealed = state.revealed.includes(index);
          buttons.push(
            new ButtonBuilder()
              .setCustomId(`mg:${game.id}:flip:${index}`)
              .setEmoji(card.matched || revealed ? card.emoji : "❔")
              .setStyle(card.matched ? ButtonStyle.Success : revealed ? ButtonStyle.Primary : ButtonStyle.Secondary)
              .setDisabled(card.matched),
          );
        }
        rows.push(buttonRow(...buttons));
      }
      components.push(...rows);
      if (components.length < 5) {
        components.push(
          buttonRow(gameButton(env, "resign", "Abandonner", ButtonStyle.Danger)),
        );
      }
    }

    return { embeds: [embed], components: combine(components) };
  },

  async handle(env, interaction, action, args) {
    const { game } = env;
    const state = game.state;
    if (interaction.user.id !== game.host_id) {
      await interaction.followUp({ content: "Cette grille appartient à quelqu'un d'autre 🐾", ephemeral: true });
      return;
    }
    if (action === "resign") {
      state.outcome = "Partie abandonnée. Les cartes retournent se cacher.";
      setTurn(game, null, 0);
      return { finished: true, winnerIds: [], outcome: "Abandon" };
    }
    if (action !== "flip" || state.mismatch) return;

    const index = Number(args[0]);
    const deck = state.deck as Card[];
    const card = deck[index];
    if (!card || card.matched || state.revealed.includes(index)) return;
    if (state.revealed.length >= 2) return;

    state.revealed.push(index);
    if (state.revealed.length === 2) {
      state.moves = Number(state.moves ?? 0) + 1;
      const [a, b] = state.revealed as number[];
      if (deck[a]!.emoji === deck[b]!.emoji) {
        deck[a]!.matched = true;
        deck[b]!.matched = true;
        state.revealed = [];
        const allMatched = deck.every((entry) => entry.matched);
        if (allMatched) {
          const seconds = Math.round((Date.now() - Number(state.startedAt)) / 1000);
          state.outcome = `Toutes les paires sont réunies en ${state.moves} tentatives ! 🐾`;
          return {
            finished: true,
            winnerIds: [game.host_id],
            outcome: "Toutes les paires trouvées",
            detail: `${state.moves} tentatives, ${seconds} s.`,
          };
        }
      } else {
        state.mismatch = true;
        env.manager.refresh(game, 1200);
      }
    }
    return;
  },

  onRefresh(env) {
    if (env.game.state.mismatch) {
      env.game.state.revealed = [];
      env.game.state.mismatch = false;
    }
  },
};
