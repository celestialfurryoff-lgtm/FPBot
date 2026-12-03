import { ButtonStyle } from "discord.js";
import type { GameModule } from "./types.js";
import {
  buttonRow,
  combine,
  gameButton,
  opponentOf,
  playerLabel,
  setTurn,
  turnLine,
} from "./helpers.js";
import { baseEmbed } from "../lib/ui.js";

const ROWS = 6;
const COLS = 7;
const EMPTY = 0 as const;

type Cell = 0 | 1 | 2;

function emptyBoard(): Cell[][] {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(EMPTY));
}

function winningLine(board: Cell[][], row: number, col: number, value: Cell): boolean {
  const directions = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (const [dr, dc] of directions) {
    let count = 1;
    for (const sign of [1, -1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r]![c] === value) {
        count++;
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (count >= 4) return true;
  }
  return false;
}

function renderBoard(board: Cell[][]): string {
  const header = "1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣";
  const lines = board.map((row) =>
    row.map((cell) => (cell === 1 ? "🔴" : cell === 2 ? "🟡" : "⚫")).join(""),
  );
  return `${header}\n${lines.join("\n")}`;
}

export const connect4: GameModule = {
  key: "connect4",

  init(game, setting) {
    game.state = { board: emptyBoard(), moves: 0, outcome: null, lastColumn: null };
    setTurn(game, game.players[0]?.id ?? null, setting.turnSeconds || 120);
  },

  render(env) {
    const { game } = env;
    const state = game.state;
    const board = state.board as Cell[][];
    const finished = game.status === "finished";
    const p1 = game.players[0];
    const p2 = game.players[1];

    const description = [
      renderBoard(board),
      `🔴 ${p1 ? `<@${p1.id}>` : "—"} · 🟡 ${p2 ? `<@${p2.id}>` : "—"}`,
      finished
        ? `**${state.outcome ?? "Partie terminée"}**`
        : state.lastColumn !== null
          ? `Dernier pion : colonne ${state.lastColumn + 1} · ${state.moves} coups joués${turnLine(game)}`
          : `À vous de jouer 🐾${turnLine(game)}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const embed = baseEmbed(env.config, env.botName, "#F08A8A")
      .setTitle(finished ? "🔴 Puissance 4 — terminé" : "🔴 Puissance 4")
      .setDescription(description);

    const components = [];
    if (!finished && game.status === "active") {
      const buttons = [];
      for (let col = 0; col < COLS; col++) {
        const full = board[0]![col] !== EMPTY;
        buttons.push(
          gameButton(env, "drop", String(col + 1), ButtonStyle.Primary, {
            args: [col],
            disabled: full,
          }),
        );
      }
      components.push(buttonRow(...buttons.slice(0, 5)));
      const second = buttons.slice(5);
      if (second.length) components.push(buttonRow(...second));
      components.push(buttonRow(gameButton(env, "resign", "Abandonner", ButtonStyle.Danger)));
    }

    return { embeds: [embed], components: combine(components) };
  },

  async handle(env, interaction, action, args) {
    const { game } = env;
    const state = game.state;
    const userId = interaction.user.id;
    if (!game.players.some((p) => p.id === userId)) {
      await interaction.followUp({ content: "Cette partie ne te concerne pas 🐾", ephemeral: true } as never);
      return;
    }

    if (action === "resign") {
      const winner = opponentOf(game, userId);
      state.outcome = `<@${userId}> abandonne. <@${winner}> gagne 🐾`;
      return {
        finished: true,
        winnerIds: winner ? [winner] : [],
        outcome: "Abandon",
      };
    }

    if (action !== "drop") return;
    if (game.turn_user_id !== userId) {
      await interaction.followUp({ content: "Attends ton tour 🐾", ephemeral: true } as never);
      return;
    }

    const col = Number(args[0]);
    if (!Number.isInteger(col) || col < 0 || col >= COLS) return;
    const board = state.board as Cell[][];
    if (board[0]![col] !== EMPTY) {
      await interaction.followUp({ content: "Cette colonne est pleine 🐾", ephemeral: true } as never);
      return;
    }

    let placedRow = -1;
    for (let row = ROWS - 1; row >= 0; row--) {
      if (board[row]![col] === EMPTY) {
        const value: Cell = game.players[0]?.id === userId ? 1 : 2;
        board[row]![col] = value;
        placedRow = row;
        break;
      }
    }

    state.moves = Number(state.moves ?? 0) + 1;
    state.lastColumn = col;
    const playerValue: Cell = game.players[0]?.id === userId ? 1 : 2;

    if (winningLine(board, placedRow, col, playerValue)) {
      state.outcome = `<@${userId}> aligne quatre pions ! Bravo 🐾`;
      return {
        finished: true,
        winnerIds: [userId],
        outcome: "Quatre alignés",
        detail: `Victoire en ${state.moves} coups.`,
      };
    }

    if (board[0]!.every((cell) => cell !== EMPTY)) {
      state.outcome = "Grille pleine, match nul. Personne ne perd, c'est déjà ça 🐾";
      return { finished: true, winnerIds: [], outcome: "Match nul" };
    }

    const other = opponentOf(game, userId);
    setTurn(game, other, env.setting.turnSeconds || 120);
    return;
  },
};
