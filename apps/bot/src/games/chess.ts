import { Chess } from "chess.js";
import { ButtonStyle } from "discord.js";
import type { GameEnv, GameModule, GameRecord, GameResult } from "./types.js";
import {
  buttonRow,
  clearTurn,
  combine,
  gameButton,
  gameMenu,
  opponentOf,
  playerLabel,
  playerName,
  setTurn,
  turnLine,
} from "./helpers.js";
import { baseEmbed } from "../lib/ui.js";

const GLYPHS: Record<string, string> = {
  p: "♟",
  n: "♞",
  b: "♝",
  r: "♜",
  q: "♛",
  k: "♚",
  P: "♙",
  N: "♘",
  B: "♗",
  R: "♖",
  Q: "♕",
  K: "♔",
};

function boardText(chess: Chess): string {
  const rows = chess.board();
  const lines: string[] = ["   a b c d e f g h"];
  rows.forEach((row, index) => {
    const rank = 8 - index;
    const cells = row.map((cell) => (cell ? GLYPHS[cell.color === "w" ? cell.type.toUpperCase() : cell.type] ?? "·" : "·"));
    lines.push(`${rank}  ${cells.join(" ")}  ${rank}`);
  });
  lines.push("   a b c d e f g h");
  return "```\n" + lines.join("\n") + "\n```";
}

function movingSide(state: Record<string, any>): "w" | "b" {
  return new Chess(state.fen).turn();
}

function sideUserId(state: Record<string, any>, color: "w" | "b"): string {
  return color === "w" ? state.white : state.black;
}

function applyMove(
  env: GameEnv,
  from: string,
  to: string,
  promotion?: string,
): GameResult | void {
  const { game, setting } = env;
  const state = game.state;
  const chess = new Chess(state.fen);
  let move;
  try {
    move = chess.move({ from, to, promotion: promotion ?? undefined });
  } catch {
    return;
  }
  if (!move) return;

  state.fen = chess.fen();
  state.lastMove = move.san;
  state.selection = null;
  state.pendingPromotion = null;
  state.drawOffer = null;

  if (chess.isGameOver()) {
    clearTurn(game);
    if (chess.isCheckmate()) {
      const loser = sideUserId(state, chess.turn());
      const winner = sideUserId(state, chess.turn() === "w" ? "b" : "w");
      state.outcome = `Échec et mat. <@${winner}> gagne, ${playerName(game, loser)} n'a plus de coup.`;
      return {
        finished: true,
        winnerIds: [winner],
        outcome: "Échec et mat",
        detail: `Mat en ${move.san}.`,
      };
    }
    state.outcome = "Nulle. Les rois peuvent souffler 🐾";
    return { finished: true, winnerIds: [], outcome: "Nulle", detail: "Position nulle." };
  }

  const next = chess.turn();
  setTurn(game, sideUserId(state, next), setting.turnSeconds || 300);
  return;
}

export const chess: GameModule = {
  key: "chess",

  init(game: GameRecord, setting) {
    const instance = new Chess();
    game.state = {
      fen: instance.fen(),
      white: game.players[0]?.id,
      black: game.players[1]?.id,
      lastMove: null,
      selection: null,
      pendingPromotion: null,
      drawOffer: null,
      outcome: null,
    };
    setTurn(game, game.players[0]?.id ?? null, setting.turnSeconds || 300);
  },

  render(env) {
    const { game } = env;
    const state = game.state;
    const chessInstance = new Chess(state.fen);
    const finished = game.status === "finished";
    const title = finished ? "♟️ Échecs — terminé" : "♟️ Échecs";
    const description = [
      boardText(chessInstance),
      `**Blancs** <@${state.white}> · **Noirs** <@${state.black}>`,
      state.lastMove ? `Dernier coup : \`${state.lastMove}\`` : "La partie commence, les blancs ouvrent.",
      chessInstance.isCheck() && !finished ? "⚠️ **Échec !**" : "",
      finished ? `**${state.outcome ?? "Partie terminée"}**` : turnLine(game),
      state.drawOffer && !finished
        ? `🤝 Nulle proposée par <@${state.drawOffer}>`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const embed = baseEmbed(env.config, env.botName, "#9A86D8")
      .setTitle(title)
      .setDescription(description);

    const components = [];
    if (!finished && game.status === "active") {
      if (state.pendingPromotion) {
        components.push(
          buttonRow(
            gameButton(env, "promote", "Dame", ButtonStyle.Primary, { emoji: "♛", args: ["q"] }),
            gameButton(env, "promote", "Tour", ButtonStyle.Secondary, { emoji: "♜", args: ["r"] }),
            gameButton(env, "promote", "Fou", ButtonStyle.Secondary, { emoji: "♝", args: ["b"] }),
            gameButton(env, "promote", "Cavalier", ButtonStyle.Secondary, { emoji: "♞", args: ["n"] }),
          ),
        );
      } else {
        const turn = movingSide(state);
        const options = [];
        for (const row of chessInstance.board()) {
          for (const cell of row) {
            if (!cell || cell.color !== turn) continue;
            const moves = chessInstance.moves({ square: cell.square as never, verbose: true });
            if (moves.length === 0) continue;
            options.push({
              label: `${GLYPHS[turn === "w" ? cell.type.toUpperCase() : cell.type]}  ${cell.square}`,
              value: cell.square,
            });
          }
        }
        if (options.length > 0) {
          const selected = state.selection?.from;
          components.push(gameMenu(env, "from", "Choisir une pièce à déplacer", options));
          if (selected) {
            const moves = chessInstance.moves({ square: selected, verbose: true }) as any[];
            const seen = new Set<string>();
            const targets = [];
            for (const move of moves) {
              if (seen.has(move.to)) continue;
              seen.add(move.to);
              targets.push({
                label: move.to,
                description: move.capture ? "Prise" : move.promotion ? "Promotion" : "Coup légal",
                value: move.to,
              });
            }
            components.push(gameMenu(env, "to", `Déplacer ${selected} vers…`, targets));
          }
        }
      }

      const drawLabel = state.drawOffer
        ? state.drawOffer === game.turn_user_id
          ? "Nulle proposée…"
          : "Accepter la nulle"
        : "Proposer la nulle";
      components.push(
        buttonRow(
          gameButton(env, "draw", drawLabel, ButtonStyle.Secondary, {
            emoji: "🤝",
            disabled: state.drawOffer === game.turn_user_id,
          }),
          gameButton(env, "resign", "Abandonner", ButtonStyle.Danger),
        ),
      );
    }

    return { embeds: [embed], components: combine(components) };
  },

  async handle(env, interaction, action, args) {
    const { game, setting } = env;
    const state = game.state;
    const userId = interaction.user.id;
    if (!game.players.some((p) => p.id === userId)) {
      await interaction.followUp({ content: "Tu regardes cette partie, mais tu ne la joues pas 🐾", ephemeral: true } as never);
      return;
    }

    if (action === "from") {
      if (game.turn_user_id !== userId) {
        await interaction.followUp({ content: "Ce n'est pas ton tour 🐾", ephemeral: true } as never);
        return;
      }
      const from = interactionsValues(interaction)[0];
      if (!from) return;
      const chessInstance = new Chess(state.fen);
      const piece = chessInstance.get(from as never);
      if (!piece || piece.color !== chessInstance.turn()) {
        await interaction.followUp({ content: "Cette pièce n'est pas à toi 🐾", ephemeral: true } as never);
        return;
      }
      if (chessInstance.moves({ square: from as never, verbose: true }).length === 0) {
        await interaction.followUp({ content: "Cette pièce ne peut pas bouger 🐾", ephemeral: true } as never);
        return;
      }
      state.selection = { userId, from };
      state.pendingPromotion = null;
      return;
    }

    if (action === "to") {
      if (game.turn_user_id !== userId || state.selection?.userId !== userId) {
        await interaction.followUp({ content: "Choisis d'abord une pièce 🐾", ephemeral: true } as never);
        return;
      }
      const to = interactionsValues(interaction)[0];
      if (!to) return;
      const from = state.selection.from as string;
      const chessInstance = new Chess(state.fen);
      const moves = chessInstance.moves({ square: from as never, verbose: true }) as any[];
      if (!moves.some((move) => move.to === to)) {
        await interaction.followUp({ content: "Ce coup n'est pas légal 🐾", ephemeral: true } as never);
        return;
      }
      if (moves.some((move) => move.to === to && move.promotion)) {
        state.pendingPromotion = { from, to };
        return;
      }
      state.selection = null;
      return applyMove(env, from, to);
    }

    if (action === "promote") {
      if (game.turn_user_id !== userId) return;
      const promotion = args[0] ?? "q";
      const { from, to } = state.pendingPromotion ?? {};
      if (!from || !to) return;
      return applyMove(env, from, to, promotion);
    }

    if (action === "resign") {
      const winner = opponentOf(game, userId);
      state.outcome = `<@${userId}> abandonne. <@${winner}> gagne, sans forcer 🐾`;
      clearTurn(game);
      return {
        finished: true,
        winnerIds: winner ? [winner] : [],
        outcome: "Abandon",
        detail: `${playerName(game, userId)} a abandonné.`,
      };
    }

    if (action === "draw") {
      if (state.drawOffer && state.drawOffer !== userId) {
        state.outcome = "Nulle acceptée. Tout le monde rentre à la maison 🐾";
        clearTurn(game);
        return { finished: true, winnerIds: [], outcome: "Nulle acceptée" };
      }
      if (state.drawOffer === userId) return;
      state.drawOffer = userId;
      return;
    }
  },
};

function interactionsValues(interaction: unknown): string[] {
  return (interaction as { values?: string[] }).values ?? [];
}
