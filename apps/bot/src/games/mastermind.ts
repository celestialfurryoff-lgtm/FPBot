import { ButtonStyle } from "discord.js";
import type { GameModule } from "./types.js";
import { buttonRow, combine, gameButton, gameMenu, pick, shuffle } from "./helpers.js";
import { baseEmbed } from "../lib/ui.js";

const COLORS = [
  { key: "R", label: "Rouge", emoji: "🔴" },
  { key: "O", label: "Orange", emoji: "🟠" },
  { key: "Y", label: "Jaune", emoji: "🟡" },
  { key: "G", label: "Vert", emoji: "🟢" },
  { key: "B", label: "Bleu", emoji: "🔵" },
  { key: "P", label: "Violet", emoji: "🟣" },
];

function emojiFor(key: string): string {
  return COLORS.find((color) => color.key === key)?.emoji ?? "⚪";
}

function evaluate(guess: string[], secret: string[]): { exact: number; partial: number } {
  let exact = 0;
  const guessRest: (string | null)[] = [];
  const secretRest: (string | null)[] = [];
  for (let i = 0; i < guess.length; i++) {
    if (guess[i] === secret[i]) exact++;
    else {
      guessRest.push(guess[i]!);
      secretRest.push(secret[i]!);
    }
  }
  let partial = 0;
  for (const color of guessRest) {
    if (!color) continue;
    const index = secretRest.indexOf(color);
    if (index >= 0) {
      partial++;
      secretRest[index] = null;
    }
  }
  return { exact, partial };
}

function feedback(exact: number, partial: number): string {
  if (exact === 0 && partial === 0) return "aucun indice";
  return `${"●".repeat(exact)}${"○".repeat(partial)}  (${exact} bien placé${exact > 1 ? "s" : ""}, ${partial} mal placé${partial > 1 ? "s" : ""})`;
}

export const mastermind: GameModule = {
  key: "mastermind",

  init(game, setting) {
    const secret = shuffle(COLORS.map((color) => color.key)).slice(0, 4);
    game.state = {
      secret,
      guesses: [],
      selection: [],
      maxAttempts: Number(setting.options.attempts ?? 10),
      outcome: null,
    };
    game.turn_user_id = game.host_id;
    game.turn_deadline = null;
  },

  render(env) {
    const { game } = env;
    const state = game.state;
    const finished = game.status === "finished";
    const guesses = state.guesses as { colors: string[]; exact: number; partial: number }[];
    const max = Number(state.maxAttempts ?? 10);
    const selection = (state.selection as string[] | undefined) ?? [];

    const lines = guesses.map((guess, index) => {
      const peg = feedback(guess.exact, guess.partial);
      return `${String(index + 1).padStart(2, " ")}. ${guess.colors.map(emojiFor).join("")}  ${peg}`;
    });

    const description = [
      `🎯 **4 couleurs différentes** parmi les six. Tu as **${max} essais**.\n● bien placé · ○ bonne couleur, mauvais endroit.`,
      guesses.length > 0 ? lines.join("\n") : "*Aucun essai pour l'instant. La patte est prête.*",
      finished
        ? `**${state.outcome ?? "Partie terminée"}**\nCombinaison : ${(state.secret as string[]).map(emojiFor).join("")}`
        : `Sélection : ${selection.length > 0 ? selection.map(emojiFor).join("") : "—"}\nEssais restants : **${max - guesses.length}**`,
    ].join("\n\n");

    const embed = baseEmbed(env.config, env.botName, "#E9A66B")
      .setTitle(finished ? "🎨 Mastermind — terminé" : "🎨 Mastermind")
      .setDescription(description);

    const components = [];
    if (!finished && game.status === "active") {
      components.push(
        gameMenu(
          env,
          "select",
          "Choisis 4 couleurs",
          COLORS.map((color) => ({ label: color.label, value: color.key, emoji: color.emoji })),
          { min: 4, max: 4 },
        ),
        buttonRow(
          gameButton(env, "submit", "Valider", ButtonStyle.Primary),
          gameButton(env, "resign", "Abandonner", ButtonStyle.Danger),
        ),
      );
    }

    return { embeds: [embed], components: combine(components) };
  },

  async handle(env, interaction, action) {
    const { game } = env;
    const state = game.state;
    if (interaction.user.id !== game.host_id) {
      await interaction.followUp({ content: "Cette partie est à quelqu'un d'autre 🐾", ephemeral: true });
      return;
    }

    if (action === "resign") {
      state.outcome = "Tu abandonnes. La combinaison reste un mystère… pour l'instant.";
      return { finished: true, winnerIds: [], outcome: "Abandon" };
    }

    if (action === "select") {
      const picked = ((interaction as { values?: string[] }).values ?? []).slice(0, 4);
      if (picked.length === 4 && new Set(picked).size === 4) state.selection = picked;
      return;
    }

    if (action !== "submit") return;
    const values = ((state.selection as string[] | undefined) ?? []).slice(0, 4);
    if (values.length !== 4 || new Set(values).size !== 4) {
      await interaction.followUp({
        content: "Choisis quatre couleurs **différentes** dans le menu, puis valide 🐾",
        ephemeral: true,
      });
      return;
    }
    state.selection = [];
    const secret = state.secret as string[];
    const { exact, partial } = evaluate(values, secret);
    state.guesses.push({ colors: values, exact, partial });

    if (exact === 4) {
      state.outcome = `Trouvé en ${state.guesses.length} essai${state.guesses.length > 1 ? "s" : ""} ! Jolie patte 🐾`;
      return {
        finished: true,
        winnerIds: [game.host_id],
        outcome: "Combinaison trouvée",
        detail: `${state.guesses.length} essais.`,
      };
    }
    if (state.guesses.length >= Number(state.maxAttempts ?? 10)) {
      state.outcome = "Plus d'essais. La combinaison était juste là, sous ta patte.";
      return { finished: true, winnerIds: [], outcome: "Perdu" };
    }
    return;
  },
};
