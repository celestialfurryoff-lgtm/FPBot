import {
  ActionRowBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import type { GameModule } from "./types.js";
import { buttonRow, combine, gameButton, pick, setTurn } from "./helpers.js";
import { baseEmbed } from "../lib/ui.js";
import { FIVE_LETTER_WORDS, WORD_SET } from "./words.js";

type Mark = "hit" | "present" | "miss";

const SQUARES: Record<Mark, string> = {
  hit: "🟩",
  present: "🟨",
  miss: "⬜",
};

function normalizeWord(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

function evaluate(guess: string, secret: string): Mark[] {
  const marks: Mark[] = Array(5).fill("miss");
  const remaining: (string | null)[] = secret.split("");
  for (let i = 0; i < 5; i++) {
    if (guess[i] === secret[i]) {
      marks[i] = "hit";
      remaining[i] = null;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (marks[i] === "hit") continue;
    const index = remaining.indexOf(guess[i]!);
    if (index >= 0) {
      marks[i] = "present";
      remaining[index] = null;
    }
  }
  return marks;
}

export const wordle: GameModule = {
  key: "wordle",

  init(game, setting) {
    game.state = {
      secret: pick([...FIVE_LETTER_WORDS]),
      guesses: [],
      maxAttempts: Math.min(8, Math.max(4, Number(setting.options.attempts ?? 6))),
      outcome: null,
      revealed: false,
    };
    setTurn(game, game.host_id, 0);
  },

  render(env) {
    const { game } = env;
    const state = game.state;
    const finished = game.status === "finished";
    const guesses = state.guesses as { word: string; marks: Mark[] }[];
    const max = Number(state.maxAttempts ?? 6);
    const revealed = finished || state.revealed;

    const rows = guesses.map(
      (guess) => `${guess.marks.map((mark) => SQUARES[mark]).join("")}  ${guess.word}`,
    );
    for (let i = guesses.length; i < max; i++) {
      rows.push("⬛⬛⬛⬛⬛");
    }

    const description = [
      `Devine le **mot de cinq lettres** en ${max} essais.\n🟩 bonne lettre, bonne place · 🟨 bonne lettre, mauvaise place`,
      rows.join("\n"),
      finished
        ? `**${state.outcome ?? "Terminé"}**${revealed ? `\nLe mot était **${state.secret}**.` : ""}`
        : `Essais restants : **${max - guesses.length}**`,
    ].join("\n\n");

    const embed = baseEmbed(env.config, env.botName, "#D9B45B")
      .setTitle(finished ? "🔤 Mot mystère — terminé" : "🔤 Mot mystère")
      .setDescription(description);

    const components = [];
    if (!finished && game.status === "active") {
      components.push(
        buttonRow(
          gameButton(env, "guess", "Proposer un mot", ButtonStyle.Primary, { emoji: "✏️" }),
          gameButton(env, "resign", "Abandonner", ButtonStyle.Danger),
        ),
      );
    }

    return { embeds: [embed], components: combine(components) };
  },

  async handle(env, interaction, action) {
    const { game } = env;
    if (interaction.user.id !== game.host_id) {
      await interaction.reply({ content: "Ce mot est réservé à son joueur 🐾", ephemeral: true });
      return;
    }
    if (action === "resign") {
      game.state.outcome = "Tu laisses tomber. Le mot reste dans son terrier.";
      game.state.revealed = true;
      return { finished: true, winnerIds: [], outcome: "Abandon" };
    }
    if (action !== "guess") return;
    const modal = new ModalBuilder()
      .setCustomId(`mg:${game.id}:word`)
      .setTitle("Ton mot de cinq lettres")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("word")
            .setLabel("Mot proposé")
            .setPlaceholder("ex: PATTE")
            .setMinLength(5)
            .setMaxLength(5)
            .setRequired(true)
            .setStyle(TextInputStyle.Short),
        ),
      );
    await interaction.showModal(modal);
  },

  async handleModal(env, interaction, action) {
    if (action !== "word") return;
    const { game } = env;
    if (interaction.user.id !== game.host_id) return;
    const state = game.state;
    const guess = normalizeWord(interaction.fields.getTextInputValue("word"));
    if (guess.length !== 5 || !WORD_SET.has(guess)) {
      await interaction.followUp({
        content: "Ce mot n'est pas dans mon petit dictionnaire 🐾 Essaie un mot courant de cinq lettres.",
        ephemeral: true,
      });
      return;
    }
    const history = state.guesses as { word: string; marks: Mark[] }[];
    if (history.some((entry) => entry.word === guess)) {
      await interaction.followUp({ content: "Tu as déjà proposé ce mot 🐾", ephemeral: true });
      return;
    }

    const secret = state.secret as string;
    const marks = evaluate(guess, secret);
    history.push({ word: guess, marks });

    if (guess === secret) {
      state.outcome = `Trouvé en ${history.length} essai${history.length > 1 ? "s" : ""} !`;
      return {
        finished: true,
        winnerIds: [game.host_id],
        outcome: "Mot trouvé",
        detail: `${history.length} essais.`,
      };
    }
    if (history.length >= Number(state.maxAttempts ?? 6)) {
      state.outcome = "Plus d'essais. Le mot s'est échappé.";
      state.revealed = true;
      return { finished: true, winnerIds: [], outcome: "Perdu" };
    }
    return;
  },
};
