import type { GameKey } from "@mochi/shared";
import type { GameModule } from "./types.js";
import { chess } from "./chess.js";
import { connect4 } from "./connect4.js";
import { battleship } from "./battleship.js";
import { mastermind } from "./mastermind.js";
import { memory } from "./memory.js";
import { wordle } from "./wordle.js";
import { quiz } from "./quiz.js";
import { petitBac } from "./petitbac.js";

export const MODULES: Record<GameKey, GameModule> = {
  chess,
  connect4,
  battleship,
  mastermind,
  memory,
  wordle,
  quiz,
  petitbac: petitBac,
};
