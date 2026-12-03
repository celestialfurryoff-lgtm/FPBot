import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from "discord.js";
import type { GameRecord, GameEnv, GameComponents } from "./types.js";

export function gameCustomId(env: GameEnv, action: string, ...args: (string | number)[]): string {
  return ["mg", env.game.id, action, ...args.map(String)].join(":");
}

export function isPlayer(game: GameRecord, userId: string): boolean {
  return game.players.some((player) => player.id === userId);
}

export function playerName(game: GameRecord, userId: string): string {
  return game.players.find((player) => player.id === userId)?.name ?? "Quelqu'un";
}

export function player(game: GameRecord, userId: string) {
  return game.players.find((p) => p.id === userId);
}

export function opponentOf(game: GameRecord, userId: string): string | null {
  return game.players.find((p) => p.id !== userId)?.id ?? null;
}

export function playerLabel(game: GameRecord, userId: string): string {
  return `<@${userId}>`;
}

export function setTurn(game: GameRecord, userId: string | null, seconds: number): void {
  game.turn_user_id = userId;
  game.turn_deadline = userId && seconds > 0 ? Date.now() + seconds * 1000 : null;
}

export function clearTurn(game: GameRecord): void {
  game.turn_user_id = null;
  game.turn_deadline = null;
}

export function turnLine(game: GameRecord): string {
  if (game.status === "finished") return "";
  if (!game.turn_user_id) return "";
  const deadline = game.turn_deadline
    ? ` · <t:${Math.floor(game.turn_deadline / 1000)}:R>`
    : "";
  return `\n\n🐾 **Au tour de** <@${game.turn_user_id}>${deadline}`;
}

export function buttonRow(...buttons: ButtonBuilder[]): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
}

export function gameButton(
  env: GameEnv,
  action: string,
  label: string,
  style: ButtonStyle = ButtonStyle.Secondary,
  options: { emoji?: string; disabled?: boolean; args?: (string | number)[] } = {},
): ButtonBuilder {
  const builder = new ButtonBuilder()
    .setCustomId(gameCustomId(env, action, ...(options.args ?? [])))
    .setLabel(label)
    .setStyle(style)
    .setDisabled(Boolean(options.disabled));
  if (options.emoji) builder.setEmoji(options.emoji);
  return builder;
}

export interface MenuOption {
  label: string;
  value: string;
  description?: string;
  emoji?: string;
  default?: boolean;
}

export function gameMenu(
  env: GameEnv,
  action: string,
  placeholder: string,
  options: MenuOption[],
  config: { min?: number; max?: number; disabled?: boolean } = {},
): ActionRowBuilder<StringSelectMenuBuilder> {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(gameCustomId(env, action))
    .setPlaceholder(placeholder)
    .setMinValues(config.min ?? 1)
    .setMaxValues(config.max ?? 1)
    .setDisabled(Boolean(config.disabled) || options.length === 0);

  const built = options.slice(0, 25).map((option) => {
    const item = new StringSelectMenuOptionBuilder().setLabel(option.label).setValue(option.value);
    if (option.description) item.setDescription(option.description.slice(0, 100));
    if (option.emoji) item.setEmoji(option.emoji);
    if (option.default) item.setDefault(true);
    return item;
  });
  if (built.length > 0) menu.addOptions(built);
  else menu.addOptions(new StringSelectMenuOptionBuilder().setLabel("—").setValue("none"));
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest > 0 ? `${minutes} min ${rest} s` : `${minutes} min`;
}

export function combine(rows: GameComponents): GameComponents {
  return rows.slice(0, 5);
}

export function mentionList(game: GameRecord): string {
  return game.players.map((p) => `<@${p.id}>`).join(", ");
}

export function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}
