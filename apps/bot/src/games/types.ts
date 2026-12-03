import type {
  ActionRowBuilder,
  AnySelectMenuInteraction,
  ButtonInteraction,
  EmbedBuilder,
  ModalSubmitInteraction,
} from "discord.js";
import type { PlayerSnapshot } from "@mochi/db";
import type { GameKey, GameSetting, GuildConfig } from "@mochi/shared";
import type { GameManager } from "./manager.js";
import type { BotEnv } from "../config.js";

export type GameState = Record<string, any>;

export interface GameRecord {
  id: string;
  guild_id: string | null;
  channel_id: string | null;
  message_id: string | null;
  game_key: GameKey;
  host_id: string;
  players: PlayerSnapshot[];
  state: GameState;
  status: "pending" | "active" | "finished";
  turn_user_id: string | null;
  turn_deadline: number | null;
  created_at: number;
  updated_at: number;
}

export type GameComponents = ActionRowBuilder<any>[];
export type ComponentInteraction = ButtonInteraction | AnySelectMenuInteraction;

export interface GameRender {
  content?: string;
  embeds: EmbedBuilder[];
  components: GameComponents;
}

export interface GameEnv {
  game: GameRecord;
  config: GuildConfig;
  setting: GameSetting;
  manager: GameManager;
  botName: string;
  env: BotEnv;
}

export interface GameResult {
  finished?: boolean;
  winnerIds?: string[];
  outcome?: string;
  detail?: string;
  quizPoints?: Record<string, number>;
}

export interface GameModule {
  key: GameKey;
  init(game: GameRecord, setting: GameSetting): void;
  render(env: GameEnv): GameRender;
  handle(
    env: GameEnv,
    interaction: ComponentInteraction,
    action: string,
    args: string[],
  ): Promise<GameResult | void>;
  handleModal?(
    env: GameEnv,
    interaction: ModalSubmitInteraction,
    action: string,
    args: string[],
  ): Promise<GameResult | void>;
  /** Appelé juste avant un rafraîchissement différé déclenché par le manager. */
  onRefresh?(env: GameEnv): void;
  onTimeout?(env: GameEnv): Promise<GameResult | void>;
}
