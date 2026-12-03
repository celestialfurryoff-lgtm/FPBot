import {
  ActionRowBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import type { GameEnv, GameModule, GameResult } from "./types.js";
import {
  buttonRow,
  combine,
  gameButton,
  mentionList,
  normalize,
  pick,
  setTurn,
  shuffle,
} from "./helpers.js";

const LETTERS = "ABCDEFGILMNOPRSTV".split("");
const CATEGORIES = [
  "Animal",
  "Ville",
  "Métier",
  "Objet",
  "Nourriture",
  "Film",
  "Couleur",
  "Sport",
  "Prénom",
  "Pays",
  "Fruit",
  "Marque",
  "Musique",
  "Légume",
];
const MEDALS = ["🥇", "🥈", "🥉"];

interface RoundHistory {
  round: number;
  letter: string;
  categories: string[];
  rows: { category: string; entries: { userId: string; answer: string; points: number }[] }[];
}

function startRound(env: GameEnv): void {
  const { game } = env;
  const state = game.state;
  const used = new Set((state.history as RoundHistory[]).map((round) => round.letter));
  const available = LETTERS.filter((letter) => !used.has(letter));
  state.letter = pick(available.length > 0 ? available : LETTERS);
  state.categories = shuffle(CATEGORIES).slice(0, 3);
  state.answers = {};
  state.submitted = [];
  state.phase = "writing";
  state.startedAt = Date.now();
  state.turn_user_id = null;
  game.turn_deadline = Date.now() + Math.max(20, env.setting.turnSeconds || 60) * 1000;
}

function revealRound(env: GameEnv): void {
  const { game } = env;
  const state = game.state;
  if (state.phase !== "writing") return;
  const answers = state.answers as Record<string, string[]>;
  const categories = state.categories as string[];
  const letter = normalize(state.letter);

  const rows: RoundHistory["rows"] = categories.map((category, index) => {
    const entries = game.players.map((player) => {
      const answer = (answers[player.id]?.[index] ?? "").trim();
      const valid = answer.length > 0 && normalize(answer).startsWith(letter);
      return { userId: player.id, answer, points: 0, valid };
    });
    const validEntries = entries.filter((entry) => entry.valid);
    for (const entry of entries) {
      if (!entry.valid) continue;
      const same = validEntries.filter(
        (other) => normalize(other.answer) === normalize(entry.answer),
      ).length;
      entry.points = same > 1 ? 1 : 2;
      (state.scores as Record<string, number>)[entry.userId] =
        Number((state.scores as Record<string, number>)[entry.userId] ?? 0) + entry.points;
    }
    return {
      category,
      entries: entries.map((entry) => ({
        userId: entry.userId,
        answer: entry.answer,
        points: entry.points,
      })),
    };
  });

  (state.history as RoundHistory[]).push({
    round: Number(state.roundIndex) + 1,
    letter,
    categories,
    rows,
  });
  state.roundResults = rows;
  state.phase = "reveal";
  state.turn_user_id = null;
  game.turn_deadline = Date.now() + 9000;
}

function nextRound(env: GameEnv): GameResult | null {
  const { game } = env;
  const state = game.state;
  state.roundIndex = Number(state.roundIndex) + 1;
  if (state.roundIndex >= Number(state.rounds)) {
    state.phase = "final";
    game.turn_deadline = null;
    const scores = state.scores as Record<string, number>;
    const best = Math.max(0, ...game.players.map((p) => Number(scores[p.id] ?? 0)));
    const winners = game.players.filter((p) => Number(scores[p.id] ?? 0) === best && best > 0).map((p) => p.id);
    state.outcome =
      winners.length > 0
        ? `${winners.map((id) => `<@${id}>`).join(", ")} ${winners.length > 1 ? "se partagent la victoire" : "gagne"} avec **${best} points** !`
        : "Aucun point marqué. Le dictionnaire a gagné.";
    return {
      finished: true,
      winnerIds: winners,
      outcome: "Petit Bac terminé",
      quizPoints: scores,
    };
  }
  startRound(env);
  return null;
}

function scoreboard(env: GameEnv): string {
  const scores = env.game.state.scores as Record<string, number>;
  return env.game.players
    .map((player) => ({ player, score: Number(scores[player.id] ?? 0) }))
    .sort((a, b) => b.score - a.score)
    .map(({ player, score }, index) => `${MEDALS[index] ?? "•"} <@${player.id}> — ${score} pts`)
    .join("\n");
}

function finishEmbed(env: GameEnv): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xc79bd6)
    .setTitle("✍️ Petit Bac — terminé")
    .setDescription(`${env.game.state.outcome}\n\n**Classement final**\n${scoreboard(env)}`)
    .setFooter({ text: env.config.footerText ? `${env.botName} · ${env.config.footerText}` : env.botName });
}

export const petitBac: GameModule = {
  key: "petitbac",

  init(game, setting) {
    game.state = {
      phase: "lobby",
      rounds: Math.min(5, Math.max(1, Number(setting.options.rounds ?? 3))),
      roundIndex: 0,
      letter: null,
      categories: [],
      answers: {},
      submitted: [],
      scores: Object.fromEntries(game.players.map((p) => [p.id, 0])),
      history: [],
      roundResults: [],
      outcome: null,
    };
    setTurn(game, null, 0);
    game.turn_deadline = Date.now() + 120_000;
  },

  render(env) {
    const { game } = env;
    const state = game.state;
    const finished = game.status === "finished";
    const phase = state.phase as string;

    if (finished) {
      return { embeds: [finishEmbed(env)], components: [] };
    }

    const embed = new EmbedBuilder()
      .setColor(0xc79bd6)
      .setFooter({ text: env.config.footerText ? `${env.botName} · ${env.config.footerText}` : env.botName });

    if (phase === "lobby") {
      embed
        .setTitle("✍️ Petit Bac — on s'installe")
        .setDescription(
          [
            "Trois catégories, une lettre, un chrono. Trouve un mot pour chaque catégorie avant les autres 🐾",
            `**Joueurs** (${game.players.length})\n${mentionList(game)}`,
            "2 points si ton mot est unique, 1 point s'il est partagé.",
          ].join("\n\n"),
        );
      return {
        embeds: [embed],
        components: combine([
          buttonRow(
            gameButton(env, "join", "Rejoindre", ButtonStyle.Success, { emoji: "🐾" }),
            gameButton(env, "start", "Commencer", ButtonStyle.Primary, { emoji: "▶️" }),
            gameButton(env, "cancel", "Annuler", ButtonStyle.Secondary),
          ),
        ]),
      };
    }

    if (phase === "writing") {
      const submitted = state.submitted as string[];
      embed
        .setTitle(`✍️ Manche ${Number(state.roundIndex) + 1}/${state.rounds} — lettre ${state.letter}`)
        .setDescription(
          [
            `## ${state.letter}`,
            (state.categories as string[]).map((category) => `• **${category}**`).join("\n"),
            `⏳ <t:${Math.floor(Number(game.turn_deadline) / 1000)}:R> · Réponses reçues : **${submitted.length}/${game.players.length}**`,
            "Chaque mot doit commencer par la lettre imposée. Pas de copie, enfin… on ne vérifie pas 🐾",
          ].join("\n\n"),
        );
      return {
        embeds: [embed],
        components: combine([
          buttonRow(
            gameButton(env, "open", "Répondre", ButtonStyle.Primary, { emoji: "✏️" }),
            gameButton(env, "submit_wait", "J'ai fini", ButtonStyle.Secondary, { disabled: true }),
          ),
        ]),
      };
    }

    const results = state.roundResults as RoundHistory["rows"];
    const letter = state.letter as string;
    const blocks = results.map((row) => {
      const entries = row.entries
        .map((entry) => {
          const player = game.players.find((p) => p.id === entry.userId);
          if (!player) return "";
          const value = entry.answer ? `« ${entry.answer} »` : "*rien*";
          return `<@${entry.userId}> ${value}${entry.points > 0 ? ` (+${entry.points})` : ""}`;
        })
        .filter(Boolean)
        .join(" · ");
      return `**${row.category}**\n${entries}`;
    });

    embed
      .setTitle(`✍️ Manche ${Number(state.roundIndex) + 1}/${state.rounds} — résultats (${letter})`)
      .setDescription([...blocks, `**Classement**\n${scoreboard(env)}`].join("\n\n"));

    return { embeds: [embed], components: [] };
  },

  async handle(env, interaction, action) {
    const { game } = env;
    const state = game.state;
    const userId = interaction.user.id;
    const phase = state.phase as string;

    if (action === "join") {
      if (phase !== "lobby") return;
      if (game.players.some((p) => p.id === userId)) return;
      if (game.players.length >= 8) {
        await interaction.followUp({ content: "Huit joueurs maximum, on reste civilisé 🐾", ephemeral: true });
        return;
      }
      game.players.push({ id: userId, name: (interaction.user.displayName ?? interaction.user.username).slice(0, 40) });
      (state.scores as Record<string, number>)[userId] = 0;
      return;
    }

    if (action === "cancel") {
      if (userId !== game.host_id) return;
      state.outcome = "Petit Bac annulé. On garde les mots pour plus tard 🐾";
      return { finished: true, winnerIds: [], outcome: "Annulé" };
    }

    if (action === "start") {
      if (phase !== "lobby" || userId !== game.host_id) return;
      startRound(env);
      return;
    }

    if (action === "open") {
      if (phase !== "writing") return;
      if (!game.players.some((p) => p.id === userId)) {
        await interaction.reply({ content: "Rejoins la partie avant de répondre 🐾", ephemeral: true });
        return;
      }
      if ((state.submitted as string[]).includes(userId)) {
        await interaction.reply({ content: "Tu as déjà envoyé tes mots pour cette manche 🐾", ephemeral: true });
        return;
      }
      const categories = state.categories as string[];
      const modal = new ModalBuilder()
        .setCustomId(`mg:${game.id}:answers`)
        .setTitle(`Lettre ${state.letter} — tes mots`)
        .addComponents(
          ...categories.map((category, index) =>
            new ActionRowBuilder<TextInputBuilder>().addComponents(
              new TextInputBuilder()
                .setCustomId(`cat${index}`)
                .setLabel(category.slice(0, 45))
                .setPlaceholder(`Un ${category.toLowerCase()} en ${state.letter}…`)
                .setMaxLength(40)
                .setRequired(false)
                .setStyle(TextInputStyle.Short),
            ),
          ),
        );
      await interaction.showModal(modal);
      return;
    }
  },

  async handleModal(env, interaction, action) {
    if (action !== "answers") return;
    const { game } = env;
    const state = game.state;
    const userId = interaction.user.id;
    if (state.phase !== "writing") return;
    if (!game.players.some((p) => p.id === userId)) return;
    if ((state.submitted as string[]).includes(userId)) return;

    const categories = state.categories as string[];
    const values = categories.map((_, index) => {
      try {
        return interaction.fields.getTextInputValue(`cat${index}`).trim().slice(0, 40);
      } catch {
        return "";
      }
    });
    (state.answers as Record<string, string[]>)[userId] = values;
    (state.submitted as string[]).push(userId);

    if ((state.submitted as string[]).length >= game.players.length) {
      revealRound(env);
    }
    return;
  },

  async onTimeout(env) {
    const state = env.game.state;
    if (state.phase === "lobby") {
      if (env.game.players.length <= 1) {
        // On garde le lobby ouvert tant qu'un second joueur peut arriver.
        env.game.turn_deadline = null;
        return;
      }
      state.outcome = "Personne n'est venu. Les lettres attendront sagement 🐾";
      return { finished: true, winnerIds: [], outcome: "Lobby fermé" };
    }
    if (state.phase === "writing") {
      revealRound(env);
      return;
    }
    if (state.phase === "reveal") {
      const result = nextRound(env);
      if (result) return result;
      return;
    }
  },
};
