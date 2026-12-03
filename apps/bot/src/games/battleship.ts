import { ButtonStyle } from "discord.js";
import type { GameModule, GameEnv } from "./types.js";
import {
  buttonRow,
  combine,
  gameButton,
  gameMenu,
  opponentOf,
  setTurn,
  turnLine,
} from "./helpers.js";
import { baseEmbed } from "../lib/ui.js";

const SIZE = 10;
const LETTERS = "ABCDEFGHIJ";
const SHIPS = [
  { name: "Porte-avions", size: 5 },
  { name: "Cuirassé", size: 4 },
  { name: "Croiseur", size: 3 },
  { name: "Sous-marin", size: 3 },
  { name: "Destroyer", size: 2 },
];

type Orientation = "h" | "v";

interface Ship {
  name: string;
  size: number;
  cells: number[];
  sunk: boolean;
}

interface Fleet {
  ships: Ship[];
}

function coord(cell: number): string {
  return `${LETTERS[Math.floor(cell / SIZE)]}${(cell % SIZE) + 1}`;
}

function cellsFor(row: number, col: number, size: number, orientation: Orientation): number[] | null {
  if (orientation === "h") {
    if (col + size > SIZE) return null;
    return Array.from({ length: size }, (_, i) => row * SIZE + col + i);
  }
  if (row + size > SIZE) return null;
  return Array.from({ length: size }, (_, i) => (row + i) * SIZE + col);
}

function overlaps(cells: number[], fleet: Fleet): boolean {
  return cells.some((cell) => fleet.ships.some((ship) => ship.cells.includes(cell)));
}

function randomFleet(startIndex = 0, existing: Ship[] = []): Ship[] {
  const ships = [...existing];
  for (let i = startIndex; i < SHIPS.length; i++) {
    const def = SHIPS[i]!;
    let placed = false;
    for (let attempt = 0; attempt < 400 && !placed; attempt++) {
      const orientation: Orientation = Math.random() < 0.5 ? "h" : "v";
      const row = Math.floor(Math.random() * SIZE);
      const col = Math.floor(Math.random() * SIZE);
      const cells = cellsFor(row, col, def.size, orientation);
      if (!cells) continue;
      if (overlaps(cells, { ships })) continue;
      ships.push({ name: def.name, size: def.size, cells, sunk: false });
      placed = true;
    }
    if (!placed) return randomFleet(0, []);
  }
  return ships;
}

function ownBoard(fleet: Fleet): string {
  const shipCells = new Set(fleet.ships.flatMap((ship) => ship.cells));
  const lines = [`    ${Array.from({ length: SIZE }, (_, i) => (i + 1) % 10).join(" ")}`];
  for (let row = 0; row < SIZE; row++) {
    const cells = [];
    for (let col = 0; col < SIZE; col++) {
      cells.push(shipCells.has(row * SIZE + col) ? "■" : "·");
    }
    lines.push(`${LETTERS[row]}   ${cells.join(" ")}`);
  }
  return "```\n" + lines.join("\n") + "\n```";
}

function targetBoard(fleet: Fleet, shots: number[]): string {
  const shotSet = new Set(shots);
  const sunk = new Set(fleet.ships.filter((ship) => ship.sunk).flatMap((ship) => ship.cells));
  const hit = new Set(fleet.ships.flatMap((ship) => ship.cells));
  const lines = [`    ${Array.from({ length: SIZE }, (_, i) => (i + 1) % 10).join(" ")}`];
  for (let row = 0; row < SIZE; row++) {
    const cells = [];
    for (let col = 0; col < SIZE; col++) {
      const cell = row * SIZE + col;
      if (sunk.has(cell)) cells.push("▓");
      else if (shotSet.has(cell) && hit.has(cell)) cells.push("✕");
      else if (shotSet.has(cell)) cells.push("○");
      else cells.push("·");
    }
    lines.push(`${LETTERS[row]}   ${cells.join(" ")}`);
  }
  return "```\n" + lines.join("\n") + "\n```";
}

function remaining(fleet: Fleet): number {
  return fleet.ships.filter((ship) => !ship.sunk).length;
}

function startBattle(env: GameEnv): void {
  const { game } = env;
  game.state.phase = "battle";
  game.state.lastResult = {};
  for (const player of game.players) {
    game.state.pending[player.id] = { row: null, col: null };
  }
  const first = game.players[0]?.id ?? null;
  setTurn(game, first, env.setting.turnSeconds || 120);
  game.turn_deadline = Date.now() + (env.setting.turnSeconds || 120) * 1000;
}

export const battleship: GameModule = {
  key: "battleship",

  init(game, setting) {
    const fleets: Record<string, Fleet> = {};
    const placement: Record<string, any> = {};
    const ready: Record<string, boolean> = {};
    const shots: Record<string, number[]> = {};
    const pending: Record<string, any> = {};
    for (const player of game.players) {
      fleets[player.id] = { ships: [] };
      placement[player.id] = { index: 0, row: 0, col: 0, orientation: "h" as Orientation };
      ready[player.id] = false;
      shots[player.id] = [];
      pending[player.id] = { row: null, col: null };
    }
    game.state = {
      phase: "placement",
      fleets,
      placement,
      ready,
      shots,
      pending,
      lastResult: {},
      outcome: null,
    };
    game.turn_user_id = null;
    game.turn_deadline = Date.now() + Math.max(600, (setting.turnSeconds || 120) * 5) * 1000;
  },

  render(env) {
    const { game } = env;
    const state = game.state;
    const finished = game.status === "finished";
    const placementPhase = !finished && state.phase === "placement";
    const components = [];

    if (placementPhase) {
      const p1 = game.players[0];
      const p2 = game.players[1];
      const lines = [
        "**Placement des flottes** — chacun cache ses bateaux, pas de triche 🐾",
        p1 ? `• <@${p1.id}> : ${state.ready[p1.id] ? "✅ prêt" : `${state.placement[p1.id].index}/5 placés`}` : "",
        p2 ? `• <@${p2.id}> : ${state.ready[p2.id] ? "✅ prêt" : `${state.placement[p2.id].index}/5 placés`}` : "",
        "",
        "Choisis une case de départ et une orientation, puis **Placer**. Tu peux aussi laisser la patte faire avec **Aléatoire**.",
      ];
      const embed = baseEmbed(env.config, env.botName, "#6FA8DC")
        .setTitle("🚢 Bataille navale — placement")
        .setDescription(lines.filter(Boolean).join("\n"));
      components.push(
        gameMenu(env, "row", "Ligne", LETTERS.split("").map((letter) => ({ label: letter, value: letter }))),
        gameMenu(env, "col", "Colonne", Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: String(i) }))),
        gameMenu(env, "orient", "Orientation", [
          { label: "Horizontal", value: "h" },
          { label: "Vertical", value: "v" },
        ]),
        buttonRow(
          gameButton(env, "place", "Placer le bateau", ButtonStyle.Primary),
          gameButton(env, "random", "Aléatoire", ButtonStyle.Secondary, { emoji: "🎲" }),
        ),
        buttonRow(
          gameButton(env, "fleet", "Ma flotte", ButtonStyle.Secondary, { emoji: "🗺️" }),
          gameButton(env, "resign", "Abandonner", ButtonStyle.Danger),
        ),
      );
      return { embeds: [embed], components: combine(components) };
    }

    const p1 = game.players[0];
    const p2 = game.players[1];
    const blocks = [];
    if (p1) {
      const opponentFleet = state.fleets[p2?.id ?? ""] as Fleet | undefined;
      blocks.push(
        `**🎯 Tirs de <@${p1.id}>** · ${opponentFleet ? `${remaining(opponentFleet)} bateau(x) restant(s)` : ""}\n${targetBoard(opponentFleet ?? { ships: [] }, state.shots[p1.id] ?? [])}`,
      );
    }
    if (p2) {
      const opponentFleet = state.fleets[p1?.id ?? ""] as Fleet | undefined;
      blocks.push(
        `**🎯 Tirs de <@${p2.id}>** · ${opponentFleet ? `${remaining(opponentFleet)} bateau(x) restant(s)` : ""}\n${targetBoard(opponentFleet ?? { ships: [] }, state.shots[p2.id] ?? [])}`,
      );
    }
    blocks.push("· inconnu · ○ raté · ✕ touché · ▓ coulé");

    const current = game.turn_user_id;
    const last = current ? state.lastResult[current] : null;
    const pending = current ? state.pending[current] : null;
    const target =
      pending && pending.row !== null && pending.col !== null
        ? `${LETTERS[pending.row]}${Number(pending.col) + 1}`
        : "aucune";

    const description = [
      ...blocks,
      finished ? `**${state.outcome ?? "Partie terminée"}**` : turnLine(game),
      !finished && last ? last : "",
      !finished ? `Coordonnée visée : **${target}**` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const embed = baseEmbed(env.config, env.botName, "#6FA8DC")
      .setTitle(finished ? "🚢 Bataille navale — terminée" : "🚢 Bataille navale")
      .setDescription(description);

    if (!finished && game.status === "active" && state.phase === "battle") {
      const activePending = current ? state.pending[current] : { row: null, col: null };
      components.push(
        gameMenu(env, "row", "Ligne à viser", LETTERS.split("").map((letter) => ({ label: letter, value: letter }))),
        gameMenu(env, "col", "Colonne à viser", Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: String(i) }))),
        buttonRow(
          gameButton(env, "fire", "Tirer", ButtonStyle.Primary, { emoji: "💥", disabled: !current }),
          gameButton(env, "fleet", "Ma flotte", ButtonStyle.Secondary, { emoji: "🗺️" }),
          gameButton(env, "resign", "Abandonner", ButtonStyle.Danger),
        ),
      );
      void activePending;
    }

    return { embeds: [embed], components: combine(components) };
  },

  async handle(env, interaction, action) {
    const { game } = env;
    const state = game.state;
    const userId = interaction.user.id;
    if (!game.players.some((p) => p.id === userId)) {
      await interaction.followUp({ content: "Tu n'es pas dans cette partie 🐾", ephemeral: true });
      return;
    }

    const values = (interaction as { values?: string[] }).values ?? [];

    if (action === "row" || action === "col") {
      const target = state.phase === "placement" ? state.placement[userId] : state.pending[userId];
      if (!target) return;
      if (action === "row") target.row = LETTERS.indexOf(values[0] ?? "A");
      else target.col = Number(values[0] ?? 0);
      if (state.phase === "placement" && state.ready[userId]) return;
      return;
    }

    if (action === "orient") {
      if (state.phase !== "placement" || state.ready[userId]) return;
      state.placement[userId].orientation = values[0] === "v" ? "v" : "h";
      return;
    }

    if (action === "fleet") {
      const fleet = state.fleets[userId] as Fleet;
      const ships = fleet.ships.map((ship) => `${ship.name} (${ship.size})`).join(", ") || "aucun bateau placé";
      await interaction.followUp({
        content: `🗺️ **Ta flotte** — ${ships}\n${ownBoard(fleet)}`,
        ephemeral: true,
      });
      return;
    }

    if (action === "random") {
      if (state.phase !== "placement" || state.ready[userId]) return;
      const placement = state.placement[userId];
      const fleet = state.fleets[userId] as Fleet;
      fleet.ships = randomFleet(placement.index, fleet.ships);
      placement.index = 5;
      state.ready[userId] = true;
      if (game.players.every((p) => state.ready[p.id])) startBattle(env);
      return;
    }

    if (action === "place") {
      if (state.phase !== "placement" || state.ready[userId]) return;
      const placement = state.placement[userId];
      const def = SHIPS[placement.index];
      if (!def) return;
      const fleet = state.fleets[userId] as Fleet;
      const cells = cellsFor(placement.row, placement.col, def.size, placement.orientation);
      if (!cells) {
        await interaction.followUp({
          content: `Le ${def.name} ne tient pas ici. Décale-le ou change d'orientation 🐾`,
          ephemeral: true,
        });
        return;
      }
      if (overlaps(cells, fleet)) {
        await interaction.followUp({ content: "Deux bateaux ne peuvent pas se chevaucher 🐾", ephemeral: true });
        return;
      }
      fleet.ships.push({ name: def.name, size: def.size, cells, sunk: false });
      placement.index += 1;
      if (placement.index >= SHIPS.length) {
        state.ready[userId] = true;
        if (game.players.every((p) => state.ready[p.id])) startBattle(env);
      }
      return;
    }

    if (action === "resign") {
      const winner = opponentOf(game, userId);
      state.outcome = `<@${userId}> abandonne. <@${winner}> remporte la bataille 🐾`;
      return { finished: true, winnerIds: winner ? [winner] : [], outcome: "Abandon" };
    }

    if (action === "fire") {
      if (state.phase !== "battle" || game.turn_user_id !== userId) {
        await interaction.followUp({ content: "Ce n'est pas ton tour de tirer 🐾", ephemeral: true });
        return;
      }
      const pending = state.pending[userId];
      if (!pending || pending.row === null || pending.col === null) {
        await interaction.followUp({ content: "Choisis une ligne et une colonne 🐾", ephemeral: true });
        return;
      }
      const cell = Number(pending.row) * SIZE + Number(pending.col);
      const shots = state.shots[userId] as number[];
      if (shots.includes(cell)) {
        await interaction.followUp({ content: "Tu as déjà tiré sur cette case 🐾", ephemeral: true });
        return;
      }
      const opponentId = opponentOf(game, userId);
      if (!opponentId) return;
      const fleet = state.fleets[opponentId] as Fleet;
      const ship = fleet.ships.find((entry) => entry.cells.includes(cell));
      shots.push(cell);
      state.pending[userId] = { row: null, col: null };

      let message: string;
      if (ship) {
        const touched = ship.cells.every((shipCell) => shots.includes(shipCell));
        ship.sunk = touched;
        message = touched
          ? `💥 ${coord(cell)} — **${ship.name} coulé !**`
          : `💥 ${coord(cell)} — touché !`;
      } else {
        message = `💦 ${coord(cell)} — à l'eau.`;
      }
      state.lastResult[userId] = message;

      if (fleet.ships.every((entry) => entry.sunk)) {
        state.outcome = `<@${userId}> coule toute la flotte adverse. Victoire ! 🐾`;
        return {
          finished: true,
          winnerIds: [userId],
          outcome: "Flotte coulée",
          detail: `${game.players.find((p) => p.id === userId)?.name} a gagné.`,
        };
      }

      const other = opponentOf(game, userId);
      state.lastResult[other ?? ""] = message;
      setTurn(game, other, env.setting.turnSeconds || 120);
      return;
    }
  },

  async onTimeout(env) {
    const { game } = env;
    if (game.state.phase === "placement") {
      game.state.outcome = "Temps de placement écoulé. La marine abandonne 🐾";
      return { finished: true, winnerIds: [], outcome: "Placement interrompu" };
    }
    const loser = game.turn_user_id;
    const winner = loser ? opponentOf(game, loser) : null;
    game.state.outcome = loser
      ? `<@${loser}> s'est endormi. <@${winner}> gagne 🐾`
      : "Temps écoulé.";
    return { finished: true, winnerIds: winner ? [winner] : [], outcome: "Temps écoulé" };
  },
};
