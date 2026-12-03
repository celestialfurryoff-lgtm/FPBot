import { ButtonStyle, EmbedBuilder } from "discord.js";
import type { GameEnv, GameModule, GameResult } from "./types.js";
import {
  buttonRow,
  combine,
  gameButton,
  mentionList,
  pick,
  setTurn,
  shuffle,
} from "./helpers.js";
import { baseEmbed } from "../lib/ui.js";

interface Question {
  question: string;
  options: [string, string, string, string];
  answer: number;
  category: string;
}

const QUESTIONS: Question[] = [
  { question: "Quelle est la capitale de l'Australie ?", options: ["Sydney", "Canberra", "Melbourne", "Perth"], answer: 1, category: "Géographie" },
  { question: "Combien de pattes a une araignée ?", options: ["6", "8", "10", "12"], answer: 1, category: "Nature" },
  { question: "Quel est le plus grand animal du monde ?", options: ["L'éléphant d'Afrique", "La baleine bleue", "Le cachalot", "La girafe"], answer: 1, category: "Nature" },
  { question: "En quelle année a débuté la Révolution française ?", options: ["1776", "1789", "1799", "1804"], answer: 1, category: "Histoire" },
  { question: "Quel est le plus grand océan du monde ?", options: ["Atlantique", "Indien", "Pacifique", "Arctique"], answer: 2, category: "Géographie" },
  { question: "Combien de joueurs compose une équipe de football sur le terrain ?", options: ["9", "10", "11", "12"], answer: 2, category: "Sport" },
  { question: "Quel métal est le composant principal de l'acier ?", options: ["Cuivre", "Fer", "Aluminium", "Zinc"], answer: 1, category: "Sciences" },
  { question: "Qui a peint La Joconde ?", options: ["Michel-Ange", "Raphaël", "Léonard de Vinci", "Botticelli"], answer: 2, category: "Art" },
  { question: "Quelle planète est la plus proche du Soleil ?", options: ["Vénus", "Mercure", "Mars", "Terre"], answer: 1, category: "Sciences" },
  { question: "Quel est le symbole chimique de l'or ?", options: ["Ag", "Au", "Fe", "Or"], answer: 1, category: "Sciences" },
  { question: "Dans quel pays le judo est-il né ?", options: ["Chine", "Corée", "Japon", "Thaïlande"], answer: 2, category: "Sport" },
  { question: "Quel est le plus long fleuve de France ?", options: ["La Seine", "Le Rhône", "La Loire", "La Garonne"], answer: 2, category: "Géographie" },
  { question: "Quelle est la capitale du Canada ?", options: ["Toronto", "Montréal", "Ottawa", "Vancouver"], answer: 2, category: "Géographie" },
  { question: "Quel gaz les plantes absorbent-elles pendant la photosynthèse ?", options: ["Oxygène", "Azote", "Dioxyde de carbone", "Hydrogène"], answer: 2, category: "Nature" },
  { question: "Combien de touches compte un piano standard ?", options: ["76", "82", "88", "96"], answer: 2, category: "Musique" },
  { question: "Quel est le plus petit os du corps humain ?", options: ["L'étrier", "La rotule", "Le radius", "La clavicule"], answer: 0, category: "Sciences" },
  { question: "Quel est le plus grand désert chaud du monde ?", options: ["Gobi", "Sahara", "Kalahari", "Atacama"], answer: 1, category: "Géographie" },
  { question: "Qui a écrit Les Misérables ?", options: ["Émile Zola", "Victor Hugo", "Gustave Flaubert", "Albert Camus"], answer: 1, category: "Littérature" },
  { question: "Quel est le pluriel du mot « cheval » ?", options: ["Chevals", "Chevaux", "Chevaus", "Chevale"], answer: 1, category: "Langue" },
  { question: "Combien de côtés possède un hexagone ?", options: ["5", "6", "7", "8"], answer: 1, category: "Maths" },
  { question: "Quelle est la monnaie du Japon ?", options: ["Won", "Yuan", "Yen", "Ringgit"], answer: 2, category: "Géographie" },
  { question: "Quel organe pompe le sang dans le corps ?", options: ["Le foie", "Le cœur", "Les poumons", "Les reins"], answer: 1, category: "Sciences" },
  { question: "Quel est le plus haut sommet du monde ?", options: ["K2", "Everest", "Denali", "Kilimandjaro"], answer: 1, category: "Géographie" },
  { question: "Combien de minutes y a-t-il dans une journée ?", options: ["1240", "1340", "1440", "1540"], answer: 2, category: "Maths" },
  { question: "Quelle est la capitale de l'Italie ?", options: ["Milan", "Naples", "Rome", "Turin"], answer: 2, category: "Géographie" },
  { question: "En quelle année l'Homme a-t-il marché sur la Lune pour la première fois ?", options: ["1959", "1965", "1969", "1972"], answer: 2, category: "Histoire" },
  { question: "Quel est le plus grand mammifère terrestre ?", options: ["Le rhinocéros", "L'éléphant d'Afrique", "L'hippopotame", "Le buffle"], answer: 1, category: "Nature" },
  { question: "Quelle couleur obtient-on en mélangeant du bleu et du jaune ?", options: ["Violet", "Orange", "Vert", "Marron"], answer: 2, category: "Arts" },
  { question: "Combien de joueurs sont sur un terrain de basket-ball ?", options: ["8", "10", "12", "14"], answer: 1, category: "Sport" },
  { question: "Quelle mer est la plus salée ?", options: ["Mer Rouge", "Mer Morte", "Mer Noire", "Mer Baltique"], answer: 1, category: "Géographie" },
  { question: "Quel est le plus petit pays du monde ?", options: ["Monaco", "Saint-Marin", "Le Vatican", "Le Liechtenstein"], answer: 2, category: "Géographie" },
  { question: "Combien de dents compte en moyenne un adulte ?", options: ["28", "30", "32", "34"], answer: 2, category: "Sciences" },
  { question: "Quel est le plus grand organe du corps humain ?", options: ["Le foie", "La peau", "Les poumons", "L'intestin"], answer: 1, category: "Sciences" },
  { question: "Qui a composé la Cinquième Symphonie ?", options: ["Mozart", "Beethoven", "Bach", "Chopin"], answer: 1, category: "Musique" },
  { question: "Quelle est la capitale de l'Espagne ?", options: ["Barcelone", "Séville", "Madrid", "Valence"], answer: 2, category: "Géographie" },
  { question: "Quel est le nom du navire de la mission Apollo 11 ?", options: ["Columbia", "Eagle", "Endeavour", "Discovery"], answer: 0, category: "Histoire" },
];

const CHOICES = ["A", "B", "C", "D"];
const MEDALS = ["🥇", "🥈", "🥉"];

function questionTimeout(setting: { turnSeconds: number }): number {
  return Math.max(10, setting.turnSeconds || 20);
}

function reveal(env: GameEnv): void {
  const { game } = env;
  const state = game.state;
  if (state.phase !== "question") return;
  const question = (state.questions as Question[])[Number(state.index)]!;
  const results: { userId: string; choice: number | null; correct: boolean; points: number }[] = [];
  const limit = questionTimeout(env.setting) * 1000;

  for (const player of game.players) {
    const answer = state.answers[player.id] as { choice: number; ms: number } | undefined;
    let points = 0;
    const correct = Boolean(answer && answer.choice === question.answer);
    if (correct && answer) {
      const ratio = Math.min(1, answer.ms / limit);
      points = 10 + Math.round((1 - ratio) * 5);
    }
    state.scores[player.id] = Number(state.scores[player.id] ?? 0) + points;
    results.push({ userId: player.id, choice: answer?.choice ?? null, correct, points });
  }

  state.results = results;
  state.phase = "reveal";
  state.turn_user_id = null;
  game.turn_deadline = Date.now() + 6500;
}

function next(env: GameEnv): GameResult | null {
  const { game } = env;
  const state = game.state;
  const questions = state.questions as Question[];
  state.index = Number(state.index) + 1;
  state.answers = {};
  state.results = [];

  if (state.index >= questions.length) {
    state.phase = "final";
    state.turn_user_id = null;
    game.turn_deadline = null;
    const scores = state.scores as Record<string, number>;
    const best = Math.max(0, ...game.players.map((p) => Number(scores[p.id] ?? 0)));
    const winners = game.players.filter((p) => Number(scores[p.id] ?? 0) === best && best > 0).map((p) => p.id);
    state.outcome =
      winners.length > 0
        ? `${winners.map((id) => `<@${id}>`).join(", ")} ${winners.length > 1 ? "se partagent la première place" : "remporte le quiz"} avec **${best} points** !`
        : "Personne n'a marqué de point. Le quiz a gagné.";
    return {
      finished: true,
      winnerIds: winners,
      outcome: "Quiz terminé",
      quizPoints: scores,
    };
  }

  state.phase = "question";
  state.startedAt = Date.now();
  state.turn_user_id = null;
  game.turn_deadline = Date.now() + questionTimeout(env.setting) * 1000;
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

export const quiz: GameModule = {
  key: "quiz",

  init(game, setting) {
    const count = Math.min(10, Math.max(3, Number(setting.options.questions ?? 5)));
    const selected = shuffle(QUESTIONS).slice(0, count);
    game.state = {
      phase: "lobby",
      questions: selected,
      index: 0,
      answers: {},
      results: [],
      scores: Object.fromEntries(game.players.map((p) => [p.id, 0])),
      outcome: null,
    };
    setTurn(game, null, 0);
    game.turn_deadline = Date.now() + 120_000;
  },

  render(env) {
    const { game } = env;
    const state = game.state;
    const phase = state.phase as string;
    const finished = game.status === "finished";
    const embed = new EmbedBuilder();
    let components = [];

    if (finished || phase === "lobby") {
      embed
        .setColor(0x7fb7c9)
        .setTitle(finished ? "🧠 Quiz — terminé" : "🧠 Quiz — on attend du monde")
        .setDescription(
          [
            finished
              ? `${state.outcome ?? "Quiz terminé."}\n\n**Classement final**\n${scoreboard(env)}`
              : "Un petit quiz tranquille, sans pression. Clique pour rejoindre, l'hôte lance quand tout le monde est prêt.",
            finished ? "" : `**Joueurs** (${game.players.length})\n${mentionList(game)}`,
            finished ? "" : "5 à 10 questions · 10 points par bonne réponse + bonus de rapidité 🐾",
          ].join("\n\n"),
        )
        .setFooter({ text: env.config.footerText ? `${env.botName} · ${env.config.footerText}` : env.botName });

      if (!finished) {
        components.push(
          buttonRow(
            gameButton(env, "join", "Rejoindre", ButtonStyle.Success, { emoji: "🐾" }),
            gameButton(env, "start", "Lancer le quiz", ButtonStyle.Primary, {
              emoji: "▶️",
              disabled: game.players.length < 1,
            }),
            gameButton(env, "cancel", "Annuler", ButtonStyle.Secondary),
          ),
        );
      }
      return { embeds: [embed], components: combine(components) };
    }

    const questions = state.questions as Question[];
    const question = questions[Number(state.index)];
    if (!question) return { embeds: [embed], components: [] };

    if (phase === "question") {
      const answered = Object.keys(state.answers as Record<string, unknown>).length;
      embed
        .setColor(0x7fb7c9)
        .setTitle(`🧠 Question ${Number(state.index) + 1}/${questions.length}`)
        .setDescription(
          [
            `*${question.category}*`,
            `## ${question.question}`,
            question.options.map((option, index) => `**${CHOICES[index]}** · ${option}`).join("\n"),
            `Réponses : **${answered}/${game.players.length}** · <t:${Math.floor(Number(game.turn_deadline) / 1000)}:R>`,
          ].join("\n\n"),
        )
        .setFooter({ text: env.config.footerText ? `${env.botName} · ${env.config.footerText}` : env.botName });

      components.push(
        buttonRow(
          ...question.options.map((option, index) =>
            gameButton(env, "answer", `${CHOICES[index]} · ${option}`.slice(0, 80), ButtonStyle.Secondary, {
              args: [index],
            }),
          ),
        ),
      );
      return { embeds: [embed], components: combine(components) };
    }

    if (phase === "reveal") {
      const results = state.results as { userId: string; choice: number | null; correct: boolean; points: number }[];
      embed
        .setColor(0x8fc7a8)
        .setTitle(`🧠 Réponse — ${question.category}`)
        .setDescription(
          [
            `## ${question.question}`,
            `✅ **${CHOICES[question.answer]}** · ${question.options[question.answer]}`,
            results
              .map((result) => {
                const player = game.players.find((p) => p.id === result.userId);
                if (!player) return "";
                const given = result.choice === null ? "pas de réponse" : `${CHOICES[result.choice]} · ${question.options[result.choice]}`;
                return `${result.correct ? "✅" : "❌"} <@${player.id}> — ${given}${result.points ? ` (+${result.points})` : ""}`;
              })
              .filter(Boolean)
              .join("\n"),
            `**Classement**\n${scoreboard(env)}`,
          ].join("\n\n"),
        )
        .setFooter({ text: "Question suivante dans quelques secondes…" });
      return { embeds: [embed], components: [] };
    }

    return { embeds: [embed], components: [] };
  },

  async handle(env, interaction, action, args) {
    const { game } = env;
    const state = game.state;
    const userId = interaction.user.id;
    const phase = state.phase as string;

    if (action === "join") {
      if (phase !== "lobby" || game.status === "finished") return;
      if (game.players.some((p) => p.id === userId)) return;
      if (game.players.length >= 8) {
        await interaction.followUp({ content: "Le canapé est complet (8 joueurs max) 🐾", ephemeral: true });
        return;
      }
      game.players.push({ id: userId, name: (interaction.user.displayName ?? interaction.user.username).slice(0, 40) });
      (state.scores as Record<string, number>)[userId] = 0;
      return;
    }

    if (action === "cancel") {
      if (userId !== game.host_id) return;
      state.outcome = "Quiz annulé. On remballe les questions 🐾";
      return { finished: true, winnerIds: [], outcome: "Annulé" };
    }

    if (action === "start") {
      if (phase !== "lobby" || userId !== game.host_id) return;
      state.phase = "question";
      state.index = 0;
      state.startedAt = Date.now();
      game.turn_deadline = Date.now() + questionTimeout(env.setting) * 1000;
      return;
    }

    if (action === "answer") {
      if (phase !== "question") return;
      if (!game.players.some((p) => p.id === userId)) {
        await interaction.followUp({ content: "Rejoins le quiz avant de répondre 🐾", ephemeral: true });
        return;
      }
      if ((state.answers as Record<string, unknown>)[userId]) {
        await interaction.followUp({ content: "Tu as déjà répondu à cette question 🐾", ephemeral: true });
        return;
      }
      const choice = Number(args[0]);
      if (!Number.isInteger(choice) || choice < 0 || choice > 3) return;
      (state.answers as Record<string, { choice: number; ms: number }>)[userId] = {
        choice,
        ms: Date.now() - Number(state.startedAt ?? Date.now()),
      };
      if (Object.keys(state.answers as Record<string, unknown>).length >= game.players.length) {
        reveal(env);
      } else {
        await interaction.followUp({ content: "Réponse enregistrée 🐾", ephemeral: true });
      }
      return;
    }
  },

  async onTimeout(env) {
    const state = env.game.state;
    if (state.phase === "lobby") {
      if (env.game.players.length <= 1) {
        // On garde le lobby ouvert tant qu'un second joueur peut arriver.
        env.game.turn_deadline = null;
        return;
      }
      state.outcome = "Personne n'est venu au quiz. Les questions attendront 🐾";
      return { finished: true, winnerIds: [], outcome: "Lobby fermé" };
    }
    if (state.phase === "question") {
      reveal(env);
      return;
    }
    if (state.phase === "reveal") {
      const result = next(env);
      if (result) return result;
      return;
    }
  },
};
