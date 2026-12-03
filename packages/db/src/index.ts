/**
 * Couche d'accès aux données (SQLite natif de Node 24).
 * Pas d'ORM : des requêtes explicites, typées et regroupées ici.
 */
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  DEFAULT_CONFIG,
  DEFAULT_WELCOME_MESSAGE,
  DEFAULT_EVENT_MESSAGE,
  DEFAULT_PATPAT_RESPONSES,
  DEFAULT_MUSIC,
  DEFAULT_OPS,
  DEFAULT_PRESENCE,
  GAME_DEFAULTS,
  GAME_KEYS,
  defaultGameSettings,
  type AnnouncementPayload,
  type AnnouncementStatus,
  type AnnouncementTemplate,
  type BotEvent,
  type BotEventType,
  type BotStatus,
  type GameKey,
  type GameResultSummary,
  type GameSetting,
  type GuildConfig,
  type GuildGameSettings,
  type GameLeaderboard,
  type GamePlayerScore,
  type LeaderboardEntry,
  type MusicLog,
  type MusicSettings,
  type MusicStatus,
  type OpsSettings,
  type PatpatStyle,
  type PresenceConfig,
  type PresenceProfile,
  type PresenceSlot,
  type ScheduledAnnouncement,
} from "@mochi/shared";

export type DB = DatabaseSync;

type SqlValue = string | number | bigint | null | Uint8Array;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS guilds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Serveur',
  icon TEXT,
  owner_id TEXT,
  member_count INTEGER NOT NULL DEFAULT 0,
  joined_at TEXT NOT NULL,
  left_at TEXT
);

CREATE TABLE IF NOT EXISTS guild_configs (
  guild_id TEXT PRIMARY KEY REFERENCES guilds(id) ON DELETE CASCADE,
  welcome_enabled INTEGER NOT NULL DEFAULT 1,
  welcome_channel_id TEXT,
  welcome_message TEXT NOT NULL,
  welcome_dm INTEGER NOT NULL DEFAULT 0,
  patpat_style TEXT NOT NULL DEFAULT 'paw',
  patpat_speed INTEGER NOT NULL DEFAULT 70,
  patpat_hearts INTEGER NOT NULL DEFAULT 1,
  patpat_responses TEXT NOT NULL,
  patpat_cooldown_seconds INTEGER NOT NULL DEFAULT 8,
  announcements_channel_id TEXT,
  event_channel_id TEXT,
  events_enabled INTEGER NOT NULL DEFAULT 1,
  event_message TEXT NOT NULL,
  embed_color TEXT NOT NULL DEFAULT '#F2A9C4',
  footer_text TEXT,
  bot_nickname TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS guild_channels (
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  type INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  parent_id TEXT,
  PRIMARY KEY (guild_id, id)
);

CREATE TABLE IF NOT EXISTS announcement_templates (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_templates_guild ON announcement_templates(guild_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS announcement_queue (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  send_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_queue_due ON announcement_queue(status, send_at);

CREATE TABLE IF NOT EXISTS game_settings (
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  game_key TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  turn_seconds INTEGER NOT NULL DEFAULT 120,
  options TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (guild_id, game_key)
);

CREATE TABLE IF NOT EXISTS active_games (
  id TEXT PRIMARY KEY,
  guild_id TEXT,
  channel_id TEXT,
  message_id TEXT,
  game_key TEXT NOT NULL,
  host_id TEXT NOT NULL,
  players TEXT NOT NULL,
  state TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  turn_user_id TEXT,
  turn_deadline INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_active_games_channel ON active_games(channel_id, status);

CREATE TABLE IF NOT EXISTS game_results (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  game_key TEXT NOT NULL,
  channel_id TEXT,
  players TEXT NOT NULL,
  winner_ids TEXT NOT NULL,
  outcome TEXT NOT NULL,
  detail TEXT,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_results_guild ON game_results(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS member_stats (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  display_name TEXT,
  patpats_given INTEGER NOT NULL DEFAULT 0,
  patpats_received INTEGER NOT NULL DEFAULT 0,
  games_played INTEGER NOT NULL DEFAULT 0,
  games_won INTEGER NOT NULL DEFAULT 0,
  quiz_points INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  global_name TEXT,
  avatar TEXT,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  token_expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS bot_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  ready INTEGER NOT NULL DEFAULT 0,
  tag TEXT,
  guild_count INTEGER NOT NULL DEFAULT 0,
  user_count INTEGER NOT NULL DEFAULT 0,
  uptime_seconds INTEGER NOT NULL DEFAULT 0,
  ping INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS bot_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_guild ON bot_events(guild_id, id DESC);

CREATE TABLE IF NOT EXISTS presence_configs (
  guild_id TEXT PRIMARY KEY REFERENCES guilds(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  base TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS presence_slots (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL,
  start_minute INTEGER NOT NULL,
  end_minute INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  profile TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_presence_slots_guild ON presence_slots(guild_id, weekday, start_minute);

CREATE TABLE IF NOT EXISTS ops_settings (
  guild_id TEXT PRIMARY KEY REFERENCES guilds(id) ON DELETE CASCADE,
  restart_enabled INTEGER NOT NULL DEFAULT 0,
  restart_times TEXT NOT NULL DEFAULT '[]',
  backup_enabled INTEGER NOT NULL DEFAULT 1,
  backup_times TEXT NOT NULL DEFAULT '[]',
  backup_retention INTEGER NOT NULL DEFAULT 7,
  last_restart_at TEXT,
  last_backup_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS music_settings (
  guild_id TEXT PRIMARY KEY REFERENCES guilds(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  inactivity_seconds INTEGER NOT NULL DEFAULT 180,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS music_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT,
  user_id TEXT,
  user_name TEXT NOT NULL DEFAULT 'Inconnu',
  query TEXT NOT NULL,
  status TEXT NOT NULL,
  title TEXT,
  url TEXT,
  duration_seconds INTEGER,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_music_logs_guild ON music_logs(guild_id, id DESC);
`;

let singleton: DB | null = null;

export function openDatabase(file?: string): DB {
  const path = file ?? process.env.DATABASE_PATH ?? "./data/mochi.db";
  if (path !== ":memory:") {
    mkdirSync(dirname(resolve(path)), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  return db;
}

/** Instance partagée dans un processus (bot ou API). */
export function getDb(): DB {
  if (!singleton) singleton = openDatabase();
  return singleton;
}

/* ────────────────────────────── helpers ────────────────────────────── */

function all<T>(db: DB, sql: string, ...params: SqlValue[]): T[] {
  return db.prepare(sql).all(...params) as unknown as T[];
}

function one<T>(db: DB, sql: string, ...params: SqlValue[]): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined;
}

function exec(db: DB, sql: string, ...params: SqlValue[]): void {
  db.prepare(sql).run(...params);
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function iso(): string {
  return new Date().toISOString();
}

/* ────────────────────────────── guildes ────────────────────────────── */

export interface GuildRow {
  id: string;
  name: string;
  icon: string | null;
  owner_id: string | null;
  member_count: number;
  joined_at: string;
  left_at: string | null;
}

export interface GuildInfoInput {
  id: string;
  name: string;
  icon: string | null;
  ownerId: string | null;
  memberCount: number;
}

export function ensureGuild(db: DB, guild: GuildInfoInput): void {
  exec(
    db,
    `INSERT INTO guilds (id, name, icon, owner_id, member_count, joined_at, left_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, icon = excluded.icon, owner_id = excluded.owner_id,
       member_count = excluded.member_count, left_at = NULL`,
    guild.id,
    guild.name,
    guild.icon,
    guild.ownerId,
    guild.memberCount,
    iso(),
  );
  ensureConfigRow(db, guild.id);
}

export function markGuildLeft(db: DB, guildId: string): void {
  exec(db, "UPDATE guilds SET left_at = ? WHERE id = ?", iso(), guildId);
}

export function updateGuildMeta(
  db: DB,
  guildId: string,
  patch: { name?: string; icon?: string | null; memberCount?: number },
): void {
  exec(
    db,
    `UPDATE guilds SET name = COALESCE(?, name), icon = COALESCE(?, icon), member_count = COALESCE(?, member_count) WHERE id = ?`,
    patch.name ?? null,
    patch.icon ?? null,
    patch.memberCount ?? null,
    guildId,
  );
}

export function getGuild(db: DB, guildId: string): GuildRow | undefined {
  return one<GuildRow>(db, "SELECT * FROM guilds WHERE id = ?", guildId);
}

export function listGuilds(db: DB): GuildRow[] {
  return all<GuildRow>(db, "SELECT * FROM guilds WHERE left_at IS NULL ORDER BY name COLLATE NOCASE");
}

export function countGuilds(db: DB): number {
  const row = one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM guilds WHERE left_at IS NULL");
  return Number(row?.n ?? 0);
}

/* ─────────────────────────── configuration ─────────────────────────── */

interface ConfigRow {
  guild_id: string;
  welcome_enabled: number;
  welcome_channel_id: string | null;
  welcome_message: string;
  welcome_dm: number;
  patpat_style: string;
  patpat_speed: number;
  patpat_hearts: number;
  patpat_responses: string;
  patpat_cooldown_seconds: number;
  announcements_channel_id: string | null;
  event_channel_id: string | null;
  events_enabled: number;
  event_message: string;
  embed_color: string;
  footer_text: string | null;
  bot_nickname: string | null;
  updated_at: string;
}

function ensureConfigRow(db: DB, guildId: string): void {
  const existing = one<{ guild_id: string }>(db, "SELECT guild_id FROM guild_configs WHERE guild_id = ?", guildId);
  if (existing) return;
  // Filet de sécurité : une guilde peut arriver par une interaction avant la synchro.
  exec(
    db,
    "INSERT INTO guilds (id, name, joined_at) VALUES (?, 'Serveur', ?) ON CONFLICT(id) DO NOTHING",
    guildId,
    iso(),
  );
  exec(
    db,
    `INSERT INTO guild_configs (
      guild_id, welcome_enabled, welcome_channel_id, welcome_message, welcome_dm,
      patpat_style, patpat_speed, patpat_hearts, patpat_responses, patpat_cooldown_seconds,
      announcements_channel_id, event_channel_id, events_enabled, event_message,
      embed_color, footer_text, bot_nickname, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    guildId,
    DEFAULT_CONFIG.welcomeEnabled ? 1 : 0,
    DEFAULT_CONFIG.welcomeChannelId,
    DEFAULT_WELCOME_MESSAGE,
    DEFAULT_CONFIG.welcomeDm ? 1 : 0,
    DEFAULT_CONFIG.patpatStyle,
    DEFAULT_CONFIG.patpatSpeed,
    DEFAULT_CONFIG.patpatHearts ? 1 : 0,
    JSON.stringify(DEFAULT_PATPAT_RESPONSES),
    DEFAULT_CONFIG.patpatCooldownSeconds,
    DEFAULT_CONFIG.announcementsChannelId,
    DEFAULT_CONFIG.eventChannelId,
    DEFAULT_CONFIG.eventsEnabled ? 1 : 0,
    DEFAULT_EVENT_MESSAGE,
    DEFAULT_CONFIG.embedColor,
    DEFAULT_CONFIG.footerText,
    DEFAULT_CONFIG.botNickname,
    iso(),
  );
}

function mapConfig(row: ConfigRow): GuildConfig {
  return {
    guildId: row.guild_id,
    welcomeEnabled: Boolean(row.welcome_enabled),
    welcomeChannelId: row.welcome_channel_id,
    welcomeMessage: row.welcome_message,
    welcomeDm: Boolean(row.welcome_dm),
    patpatStyle: (row.patpat_style === "hand" ? "hand" : "paw") as PatpatStyle,
    patpatSpeed: Number(row.patpat_speed),
    patpatHearts: Boolean(row.patpat_hearts),
    patpatResponses: parseJson<string[]>(row.patpat_responses, [...DEFAULT_PATPAT_RESPONSES]),
    patpatCooldownSeconds: Number(row.patpat_cooldown_seconds),
    announcementsChannelId: row.announcements_channel_id,
    eventChannelId: row.event_channel_id,
    eventsEnabled: Boolean(row.events_enabled),
    eventMessage: row.event_message,
    embedColor: row.embed_color,
    footerText: row.footer_text,
    botNickname: row.bot_nickname,
    updatedAt: row.updated_at,
  };
}

export function getConfig(db: DB, guildId: string): GuildConfig {
  ensureConfigRow(db, guildId);
  const row = one<ConfigRow>(db, "SELECT * FROM guild_configs WHERE guild_id = ?", guildId);
  if (!row) {
    return {
      guildId,
      ...structuredClone(DEFAULT_CONFIG),
      welcomeMessage: DEFAULT_WELCOME_MESSAGE,
      eventMessage: DEFAULT_EVENT_MESSAGE,
      patpatResponses: [...DEFAULT_PATPAT_RESPONSES],
      updatedAt: iso(),
    };
  }
  return mapConfig(row);
}

export function updateConfig(db: DB, guildId: string, patch: Partial<GuildConfig>): GuildConfig {
  ensureConfigRow(db, guildId);
  const columns: Record<string, string> = {
    welcomeEnabled: "welcome_enabled",
    welcomeChannelId: "welcome_channel_id",
    welcomeMessage: "welcome_message",
    welcomeDm: "welcome_dm",
    patpatStyle: "patpat_style",
    patpatSpeed: "patpat_speed",
    patpatHearts: "patpat_hearts",
    patpatResponses: "patpat_responses",
    patpatCooldownSeconds: "patpat_cooldown_seconds",
    announcementsChannelId: "announcements_channel_id",
    eventChannelId: "event_channel_id",
    eventsEnabled: "events_enabled",
    eventMessage: "event_message",
    embedColor: "embed_color",
    footerText: "footer_text",
    botNickname: "bot_nickname",
  };

  const sets: string[] = [];
  const values: SqlValue[] = [];
  for (const [key, column] of Object.entries(columns)) {
    if (!(key in patch)) continue;
    const value = (patch as Record<string, unknown>)[key];
    sets.push(`${column} = ?`);
    if (typeof value === "boolean") values.push(value ? 1 : 0);
    else if (Array.isArray(value)) values.push(JSON.stringify(value));
    else if (value === undefined || value === null) values.push(null);
    else values.push(value as SqlValue);
  }
  if (sets.length > 0) {
    sets.push("updated_at = ?");
    values.push(iso(), guildId);
    exec(db, `UPDATE guild_configs SET ${sets.join(", ")} WHERE guild_id = ?`, ...values);
  }
  return getConfig(db, guildId);
}

/* ─────────────────────────────── salons ────────────────────────────── */

export interface ChannelRow {
  id: string;
  name: string;
  type: number;
  position: number;
  parent_id: string | null;
}

export function replaceChannels(
  db: DB,
  guildId: string,
  channels: { id: string; name: string; type: number; position: number; parentId: string | null }[],
): void {
  db.exec("BEGIN");
  try {
    exec(db, "DELETE FROM guild_channels WHERE guild_id = ?", guildId);
    const stmt = db.prepare(
      "INSERT INTO guild_channels (guild_id, id, name, type, position, parent_id) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const channel of channels) {
      stmt.run(guildId, channel.id, channel.name, channel.type, channel.position, channel.parentId);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function listChannels(db: DB, guildId: string): ChannelRow[] {
  return all<ChannelRow>(
    db,
    "SELECT id, name, type, position, parent_id FROM guild_channels WHERE guild_id = ? ORDER BY position, name",
    guildId,
  );
}

/* ───────────────────────────── modèles ─────────────────────────────── */

interface TemplateRow {
  id: string;
  guild_id: string;
  name: string;
  payload: string;
  created_at: string;
  updated_at: string;
}

function mapTemplate(row: TemplateRow): AnnouncementTemplate {
  return {
    id: row.id,
    guildId: row.guild_id,
    name: row.name,
    payload: parseJson<AnnouncementPayload>(row.payload, {} as AnnouncementPayload),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listTemplates(db: DB, guildId: string): AnnouncementTemplate[] {
  return all<TemplateRow>(
    db,
    "SELECT * FROM announcement_templates WHERE guild_id = ? ORDER BY updated_at DESC",
    guildId,
  ).map(mapTemplate);
}

export function getTemplate(db: DB, guildId: string, id: string): AnnouncementTemplate | undefined {
  const row = one<TemplateRow>(
    db,
    "SELECT * FROM announcement_templates WHERE guild_id = ? AND id = ?",
    guildId,
    id,
  );
  return row ? mapTemplate(row) : undefined;
}

export function createTemplate(
  db: DB,
  guildId: string,
  input: { name: string; payload: AnnouncementPayload },
): AnnouncementTemplate {
  ensureConfigRow(db, guildId);
  const id = randomUUID();
  const now = iso();
  exec(
    db,
    "INSERT INTO announcement_templates (id, guild_id, name, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    id,
    guildId,
    input.name,
    JSON.stringify(input.payload),
    now,
    now,
  );
  return getTemplate(db, guildId, id)!;
}

export function updateTemplate(
  db: DB,
  guildId: string,
  id: string,
  input: { name?: string; payload?: AnnouncementPayload },
): AnnouncementTemplate | undefined {
  const current = getTemplate(db, guildId, id);
  if (!current) return undefined;
  exec(
    db,
    "UPDATE announcement_templates SET name = ?, payload = ?, updated_at = ? WHERE id = ? AND guild_id = ?",
    input.name ?? current.name,
    JSON.stringify(input.payload ?? current.payload),
    iso(),
    id,
    guildId,
  );
  return getTemplate(db, guildId, id);
}

export function deleteTemplate(db: DB, guildId: string, id: string): boolean {
  const before = one<{ id: string }>(
    db,
    "SELECT id FROM announcement_templates WHERE guild_id = ? AND id = ?",
    guildId,
    id,
  );
  if (!before) return false;
  exec(db, "DELETE FROM announcement_templates WHERE guild_id = ? AND id = ?", guildId, id);
  return true;
}

export function countTemplates(db: DB, guildId: string): number {
  const row = one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM announcement_templates WHERE guild_id = ?", guildId);
  return Number(row?.n ?? 0);
}

/* ──────────────────────────── file d'envoi ─────────────────────────── */

interface QueueRow {
  id: string;
  guild_id: string;
  channel_id: string;
  payload: string;
  send_at: string;
  status: string;
  error: string | null;
  created_at: string;
  sent_at: string | null;
}

function mapQueue(row: QueueRow): ScheduledAnnouncement {
  return {
    id: row.id,
    guildId: row.guild_id,
    channelId: row.channel_id,
    payload: parseJson<AnnouncementPayload>(row.payload, {} as AnnouncementPayload),
    sendAt: row.send_at,
    status: row.status as AnnouncementStatus,
    error: row.error,
    createdAt: row.created_at,
    sentAt: row.sent_at,
  };
}

export function enqueueAnnouncement(
  db: DB,
  input: { guildId: string; channelId: string; payload: AnnouncementPayload; sendAt: string },
): ScheduledAnnouncement {
  ensureConfigRow(db, input.guildId);
  const id = randomUUID();
  exec(
    db,
    `INSERT INTO announcement_queue (id, guild_id, channel_id, payload, send_at, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    id,
    input.guildId,
    input.channelId,
    JSON.stringify(input.payload),
    input.sendAt,
    iso(),
  );
  return getScheduled(db, id)!;
}

export function getScheduled(db: DB, id: string): ScheduledAnnouncement | undefined {
  const row = one<QueueRow>(db, "SELECT * FROM announcement_queue WHERE id = ?", id);
  return row ? mapQueue(row) : undefined;
}

export function listQueue(db: DB, guildId: string, limit = 25): ScheduledAnnouncement[] {
  return all<QueueRow>(
    db,
    "SELECT * FROM announcement_queue WHERE guild_id = ? ORDER BY send_at DESC LIMIT ?",
    guildId,
    limit,
  ).map(mapQueue);
}

export function dueAnnouncements(db: DB, nowIso: string, limit = 10): ScheduledAnnouncement[] {
  return all<QueueRow>(
    db,
    "SELECT * FROM announcement_queue WHERE status = 'pending' AND send_at <= ? ORDER BY send_at ASC LIMIT ?",
    nowIso,
    limit,
  ).map(mapQueue);
}

export function setAnnouncementStatus(
  db: DB,
  id: string,
  status: AnnouncementStatus,
  error: string | null = null,
): void {
  exec(
    db,
    "UPDATE announcement_queue SET status = ?, error = ?, sent_at = ? WHERE id = ?",
    status,
    error,
    status === "sent" ? iso() : null,
    id,
  );
}

export function cancelScheduled(db: DB, guildId: string, id: string): boolean {
  const row = one<QueueRow>(
    db,
    "SELECT * FROM announcement_queue WHERE id = ? AND guild_id = ?",
    id,
    guildId,
  );
  if (!row || row.status !== "pending") return false;
  exec(db, "UPDATE announcement_queue SET status = 'canceled' WHERE id = ?", id);
  return true;
}

export function countPending(db: DB, guildId: string): number {
  const row = one<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM announcement_queue WHERE guild_id = ? AND status = 'pending'",
    guildId,
  );
  return Number(row?.n ?? 0);
}

/* ─────────────────────────────── jeux ─────────────────────────────── */

export function getGameSettings(db: DB, guildId: string): GuildGameSettings {
  const settings = defaultGameSettings();
  const rows = all<{ game_key: string; enabled: number; turn_seconds: number; options: string }>(
    db,
    "SELECT game_key, enabled, turn_seconds, options FROM game_settings WHERE guild_id = ?",
    guildId,
  );
  for (const row of rows) {
    if (!(GAME_KEYS as readonly string[]).includes(row.game_key)) continue;
    const key = row.game_key as GameKey;
    settings[key] = {
      enabled: Boolean(row.enabled),
      turnSeconds: Number(row.turn_seconds),
      options: parseJson<Record<string, number | string | boolean>>(row.options, {}),
    };
  }
  return settings;
}

export function getGameSetting(db: DB, guildId: string, key: GameKey): GameSetting {
  return getGameSettings(db, guildId)[key];
}

export function saveGameSettings(db: DB, guildId: string, settings: GuildGameSettings): GuildGameSettings {
  ensureConfigRow(db, guildId);
  db.exec("BEGIN");
  try {
    for (const key of GAME_KEYS) {
      const setting = settings[key] ?? GAME_DEFAULTS[key];
      exec(
        db,
        `INSERT INTO game_settings (guild_id, game_key, enabled, turn_seconds, options)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, game_key) DO UPDATE SET
           enabled = excluded.enabled, turn_seconds = excluded.turn_seconds, options = excluded.options`,
        guildId,
        key,
        setting.enabled ? 1 : 0,
        Math.max(0, Math.round(setting.turnSeconds)),
        JSON.stringify(setting.options ?? {}),
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return getGameSettings(db, guildId);
}

export interface PlayerSnapshot {
  id: string;
  name: string;
}

export interface ActiveGameRow {
  id: string;
  guild_id: string | null;
  channel_id: string | null;
  message_id: string | null;
  game_key: GameKey;
  host_id: string;
  players: PlayerSnapshot[];
  state: Record<string, unknown>;
  status: "pending" | "active" | "finished";
  turn_user_id: string | null;
  turn_deadline: number | null;
  created_at: number;
  updated_at: number;
}

interface RawActiveGame {
  id: string;
  guild_id: string | null;
  channel_id: string | null;
  message_id: string | null;
  game_key: string;
  host_id: string;
  players: string;
  state: string;
  status: string;
  turn_user_id: string | null;
  turn_deadline: number | null;
  created_at: number;
  updated_at: number;
}

function mapActiveGame(row: RawActiveGame): ActiveGameRow {
  return {
    id: row.id,
    guild_id: row.guild_id,
    channel_id: row.channel_id,
    message_id: row.message_id,
    game_key: row.game_key as GameKey,
    host_id: row.host_id,
    players: parseJson<PlayerSnapshot[]>(row.players, []),
    state: parseJson<Record<string, unknown>>(row.state, {}),
    status: row.status as ActiveGameRow["status"],
    turn_user_id: row.turn_user_id,
    turn_deadline: row.turn_deadline,
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
  };
}

export function saveActiveGame(db: DB, game: ActiveGameRow): void {
  exec(
    db,
    `INSERT INTO active_games (
      id, guild_id, channel_id, message_id, game_key, host_id, players, state,
      status, turn_user_id, turn_deadline, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      message_id = excluded.message_id, state = excluded.state, status = excluded.status,
      turn_user_id = excluded.turn_user_id, turn_deadline = excluded.turn_deadline,
      updated_at = excluded.updated_at`,
    game.id,
    game.guild_id,
    game.channel_id,
    game.message_id,
    game.game_key,
    game.host_id,
    JSON.stringify(game.players),
    JSON.stringify(game.state),
    game.status,
    game.turn_user_id,
    game.turn_deadline,
    game.created_at,
    game.updated_at,
  );
}

export function getActiveGame(db: DB, id: string): ActiveGameRow | undefined {
  const row = one<RawActiveGame>(db, "SELECT * FROM active_games WHERE id = ?", id);
  return row ? mapActiveGame(row) : undefined;
}

export function findChannelGame(db: DB, channelId: string): ActiveGameRow | undefined {
  const row = one<RawActiveGame>(
    db,
    "SELECT * FROM active_games WHERE channel_id = ? AND status IN ('pending', 'active') ORDER BY created_at DESC LIMIT 1",
    channelId,
  );
  return row ? mapActiveGame(row) : undefined;
}

export function listActiveGames(db: DB, guildId: string): ActiveGameRow[] {
  return all<RawActiveGame>(
    db,
    "SELECT * FROM active_games WHERE guild_id = ? AND status IN ('pending', 'active')",
    guildId,
  ).map(mapActiveGame);
}

export function countActiveGames(db: DB, guildId: string): number {
  const row = one<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM active_games WHERE guild_id = ? AND status IN ('pending', 'active')",
    guildId,
  );
  return Number(row?.n ?? 0);
}

export function deleteActiveGame(db: DB, id: string): void {
  exec(db, "DELETE FROM active_games WHERE id = ?", id);
}

export function recordGameResult(
  db: DB,
  input: {
    guildId: string;
    gameKey: GameKey;
    channelId: string | null;
    players: PlayerSnapshot[];
    winnerIds: string[];
    outcome: string;
    detail?: string | null;
    durationSeconds: number;
    quizPoints?: Record<string, number>;
  },
): void {
  ensureConfigRow(db, input.guildId);
  const now = iso();
  exec(
    db,
    `INSERT INTO game_results (id, guild_id, game_key, channel_id, players, winner_ids, outcome, detail, duration_seconds, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    randomUUID(),
    input.guildId,
    input.gameKey,
    input.channelId,
    JSON.stringify(input.players),
    JSON.stringify(input.winnerIds),
    input.outcome,
    input.detail ?? null,
    Math.max(0, Math.round(input.durationSeconds)),
    now,
  );

  for (const player of input.players) {
    const won = input.winnerIds.includes(player.id);
    const points = input.quizPoints?.[player.id] ?? 0;
    exec(
      db,
      `INSERT INTO member_stats (guild_id, user_id, display_name, games_played, games_won, quiz_points, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, ?)
       ON CONFLICT(guild_id, user_id) DO UPDATE SET
         display_name = excluded.display_name,
         games_played = member_stats.games_played + 1,
         games_won = member_stats.games_won + excluded.games_won,
         quiz_points = member_stats.quiz_points + excluded.quiz_points,
         updated_at = excluded.updated_at`,
      input.guildId,
      player.id,
      player.name,
      won ? 1 : 0,
      points,
      now,
    );
  }
}

export function listRecentResults(db: DB, guildId: string, limit = 10): GameResultSummary[] {
  return all<{
    id: string;
    game_key: string;
    players: string;
    winner_ids: string;
    outcome: string;
    detail: string | null;
    duration_seconds: number;
    created_at: string;
  }>(
    db,
    "SELECT id, game_key, players, winner_ids, outcome, detail, duration_seconds, created_at FROM game_results WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?",
    guildId,
    limit,
  ).map((row) => ({
    id: row.id,
    gameKey: row.game_key as GameKey,
    players: parseJson<PlayerSnapshot[]>(row.players, []),
    winnerIds: parseJson<string[]>(row.winner_ids, []),
    outcome: row.outcome,
    detail: row.detail,
    durationSeconds: Number(row.duration_seconds),
    createdAt: row.created_at,
  }));
}

export function countGameResults(db: DB, guildId: string): number {
  const row = one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM game_results WHERE guild_id = ?", guildId);
  return Number(row?.n ?? 0);
}

export function gameCounts(db: DB, guildId: string): { key: GameKey; count: number }[] {
  const rows = all<{ game_key: string; n: number }>(
    db,
    "SELECT game_key, COUNT(*) AS n FROM game_results WHERE guild_id = ? GROUP BY game_key",
    guildId,
  );
  const counts = new Map(rows.map((row) => [row.game_key, Number(row.n)]));
  return GAME_KEYS.map((key) => ({ key, count: counts.get(key) ?? 0 }));
}

export function getLeaderboard(db: DB, guildId: string, limit = 10): LeaderboardEntry[] {
  return all<{
    user_id: string;
    display_name: string | null;
    games_played: number;
    games_won: number;
    patpats_given: number;
    patpats_received: number;
    quiz_points: number;
  }>(
    db,
    `SELECT user_id, display_name, games_played, games_won, patpats_given, patpats_received, quiz_points
     FROM member_stats WHERE guild_id = ?
     ORDER BY games_won DESC, quiz_points DESC, patpats_given DESC LIMIT ?`,
    guildId,
    limit,
  ).map((row) => ({
    userId: row.user_id,
    displayName: row.display_name ?? undefined,
    gamesPlayed: Number(row.games_played),
    gamesWon: Number(row.games_won),
    patpatsGiven: Number(row.patpats_given),
    patpatsReceived: Number(row.patpats_received),
    quizPoints: Number(row.quiz_points),
  }));
}

export function incrementPatpats(
  db: DB,
  guildId: string,
  giver: PlayerSnapshot,
  target: PlayerSnapshot,
): void {
  ensureConfigRow(db, guildId);
  const now = iso();
  const stmt = db.prepare(
    `INSERT INTO member_stats (guild_id, user_id, display_name, patpats_given, patpats_received, updated_at)
     VALUES (?, ?, ?, ?, 0, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET
       display_name = excluded.display_name,
       patpats_given = member_stats.patpats_given + 1,
       updated_at = excluded.updated_at`,
  );
  const stmtReceived = db.prepare(
    `INSERT INTO member_stats (guild_id, user_id, display_name, patpats_given, patpats_received, updated_at)
     VALUES (?, ?, ?, 0, 1, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET
       display_name = excluded.display_name,
       patpats_received = member_stats.patpats_received + 1,
       updated_at = excluded.updated_at`,
  );
  stmt.run(guildId, giver.id, giver.name, 1, now);
  stmtReceived.run(guildId, target.id, target.name, now);
}

export function countPatpats(db: DB, guildId: string): number {
  const row = one<{ n: number }>(
    db,
    "SELECT COALESCE(SUM(patpats_given), 0) AS n FROM member_stats WHERE guild_id = ?",
    guildId,
  );
  return Number(row?.n ?? 0);
}

/* ───────────────────────────── sessions ───────────────────────────── */

export interface SessionRow {
  token_hash: string;
  user_id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  access_token: string;
  refresh_token: string | null;
  token_expires_at: number;
  created_at: string;
  expires_at: string;
}

export function createSession(db: DB, session: SessionRow): void {
  exec(
    db,
    `INSERT INTO sessions (token_hash, user_id, username, global_name, avatar, access_token, refresh_token, token_expires_at, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    session.token_hash,
    session.user_id,
    session.username,
    session.global_name,
    session.avatar,
    session.access_token,
    session.refresh_token,
    session.token_expires_at,
    session.created_at,
    session.expires_at,
  );
}

export function getSession(db: DB, tokenHash: string): SessionRow | undefined {
  return one<SessionRow>(
    db,
    "SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?",
    tokenHash,
    iso(),
  );
}

export function updateSessionTokens(
  db: DB,
  tokenHash: string,
  tokens: { accessToken: string; refreshToken: string | null; expiresAt: number },
): void {
  exec(
    db,
    "UPDATE sessions SET access_token = ?, refresh_token = COALESCE(?, refresh_token), token_expires_at = ? WHERE token_hash = ?",
    tokens.accessToken,
    tokens.refreshToken,
    tokens.expiresAt,
    tokenHash,
  );
}

export function deleteSession(db: DB, tokenHash: string): void {
  exec(db, "DELETE FROM sessions WHERE token_hash = ?", tokenHash);
}

export function deleteExpiredSessions(db: DB): void {
  exec(db, "DELETE FROM sessions WHERE expires_at <= ?", iso());
}

/* ─────────────────────────── statut / événements ───────────────────── */

export function setBotStatus(db: DB, status: Omit<BotStatus, "updatedAt">): void {
  exec(
    db,
    `INSERT INTO bot_status (id, ready, tag, guild_count, user_count, uptime_seconds, ping, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       ready = excluded.ready, tag = excluded.tag, guild_count = excluded.guild_count,
       user_count = excluded.user_count, uptime_seconds = excluded.uptime_seconds,
       ping = excluded.ping, updated_at = excluded.updated_at`,
    status.ready ? 1 : 0,
    status.tag,
    status.guildCount,
    status.userCount,
    Math.round(status.uptimeSeconds),
    Math.round(status.ping),
    iso(),
  );
}

export function getBotStatus(db: DB): BotStatus {
  const row = one<{
    ready: number;
    tag: string | null;
    guild_count: number;
    user_count: number;
    uptime_seconds: number;
    ping: number;
    updated_at: string | null;
  }>(db, "SELECT ready, tag, guild_count, user_count, uptime_seconds, ping, updated_at FROM bot_status WHERE id = 1");
  if (!row) {
    return { ready: false, tag: null, guildCount: 0, userCount: 0, uptimeSeconds: 0, ping: 0, updatedAt: null };
  }
  return {
    ready: Boolean(row.ready),
    tag: row.tag,
    guildCount: Number(row.guild_count),
    userCount: Number(row.user_count),
    uptimeSeconds: Number(row.uptime_seconds),
    ping: Number(row.ping),
    updatedAt: row.updated_at,
  };
}

export function logEvent(
  db: DB,
  type: BotEventType,
  message: string,
  guildId: string | null = null,
): void {
  exec(
    db,
    "INSERT INTO bot_events (guild_id, type, message, created_at) VALUES (?, ?, ?, ?)",
    guildId,
    type,
    message.slice(0, 500),
    iso(),
  );
}

export function listEvents(db: DB, guildId: string | null, limit = 12): BotEvent[] {
  const rows = guildId
    ? all<{ id: number; guild_id: string | null; type: string; message: string; created_at: string }>(
        db,
        "SELECT * FROM bot_events WHERE guild_id = ? OR guild_id IS NULL ORDER BY id DESC LIMIT ?",
        guildId,
        limit,
      )
    : all<{ id: number; guild_id: string | null; type: string; message: string; created_at: string }>(
        db,
        "SELECT * FROM bot_events ORDER BY id DESC LIMIT ?",
        limit,
      );
  return rows.map((row) => ({
    id: Number(row.id),
    guildId: row.guild_id,
    type: row.type as BotEventType,
    message: row.message,
    createdAt: row.created_at,
  }));
}

export function pruneEvents(db: DB, keep = 500): void {
  exec(
    db,
    "DELETE FROM bot_events WHERE id NOT IN (SELECT id FROM bot_events ORDER BY id DESC LIMIT ?)",
    keep,
  );
}

/* ───────────────────────────── présence ────────────────────────────── */

interface PresenceRow {
  enabled: number;
  base: string;
  updated_at: string;
}

interface PresenceSlotRow {
  id: string;
  guild_id: string;
  weekday: number;
  start_minute: number;
  end_minute: number;
  label: string;
  enabled: number;
  profile: string;
  created_at: string;
}

function ensurePresenceRow(db: DB, guildId: string): void {
  ensureConfigRow(db, guildId);
  const existing = one<{ guild_id: string }>(
    db,
    "SELECT guild_id FROM presence_configs WHERE guild_id = ?",
    guildId,
  );
  if (existing) return;
  exec(
    db,
    "INSERT INTO presence_configs (guild_id, enabled, base, updated_at) VALUES (?, 1, ?, ?)",
    guildId,
    JSON.stringify(DEFAULT_PRESENCE),
    iso(),
  );
}

function mapPresenceSlot(row: PresenceSlotRow): PresenceSlot {
  return {
    id: row.id,
    weekday: Number(row.weekday),
    startMinute: Number(row.start_minute),
    endMinute: Number(row.end_minute),
    label: row.label,
    enabled: Boolean(row.enabled),
    profile: { ...DEFAULT_PRESENCE, ...parseJson<Partial<PresenceProfile>>(row.profile, {}) },
    createdAt: row.created_at,
  };
}

export function listPresenceSlots(db: DB, guildId: string): PresenceSlot[] {
  return all<PresenceSlotRow>(
    db,
    "SELECT * FROM presence_slots WHERE guild_id = ? ORDER BY weekday, start_minute",
    guildId,
  ).map(mapPresenceSlot);
}

export function getPresence(db: DB, guildId: string): PresenceConfig {
  ensurePresenceRow(db, guildId);
  const row = one<PresenceRow>(
    db,
    "SELECT enabled, base, updated_at FROM presence_configs WHERE guild_id = ?",
    guildId,
  );
  return {
    guildId,
    enabled: row ? Boolean(row.enabled) : true,
    base: { ...DEFAULT_PRESENCE, ...parseJson<Partial<PresenceProfile>>(row?.base, {}) },
    slots: listPresenceSlots(db, guildId),
    updatedAt: row?.updated_at ?? iso(),
  };
}

export function savePresence(
  db: DB,
  guildId: string,
  input: { enabled: boolean; base: PresenceProfile; slots: PresenceSlot[] },
): PresenceConfig {
  ensurePresenceRow(db, guildId);
  const now = iso();
  exec(
    db,
    "UPDATE presence_configs SET enabled = ?, base = ?, updated_at = ? WHERE guild_id = ?",
    input.enabled ? 1 : 0,
    JSON.stringify(input.base),
    now,
    guildId,
  );
  exec(db, "DELETE FROM presence_slots WHERE guild_id = ?", guildId);
  for (const slot of input.slots) {
    exec(
      db,
      `INSERT INTO presence_slots (
        id, guild_id, weekday, start_minute, end_minute, label, enabled, profile, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      slot.id,
      guildId,
      slot.weekday,
      slot.startMinute,
      slot.endMinute,
      slot.label,
      slot.enabled ? 1 : 0,
      JSON.stringify(slot.profile),
      slot.createdAt ?? now,
    );
  }
  return getPresence(db, guildId);
}

/** Profil actif à un instant donné : créneau de l'emploi du temps, sinon la présence de base. */
export function presenceAt(
  presence: PresenceConfig,
  date: Date = new Date(),
): { profile: PresenceProfile; label: string | null; slotId: string | null } {
  const weekday = date.getDay();
  const minute = date.getHours() * 60 + date.getMinutes();
  const slot = presence.slots.find(
    (item) =>
      item.enabled &&
      item.weekday === weekday &&
      minute >= item.startMinute &&
      minute < item.endMinute,
  );
  return slot
    ? { profile: slot.profile, label: slot.label || null, slotId: slot.id }
    : { profile: presence.base, label: null, slotId: null };
}

/* ─────────────────────── ops (redémarrage / backups) ───────────────── */

interface OpsRow {
  restart_enabled: number;
  restart_times: string;
  backup_enabled: number;
  backup_times: string;
  backup_retention: number;
  last_restart_at: string | null;
  last_backup_at: string | null;
  updated_at: string;
}

function ensureOpsRow(db: DB, guildId: string): void {
  ensureConfigRow(db, guildId);
  const existing = one<{ guild_id: string }>(
    db,
    "SELECT guild_id FROM ops_settings WHERE guild_id = ?",
    guildId,
  );
  if (existing) return;
  exec(
    db,
    `INSERT INTO ops_settings (
      guild_id, restart_enabled, restart_times, backup_enabled, backup_times,
      backup_retention, last_restart_at, last_backup_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
    guildId,
    DEFAULT_OPS.restartEnabled ? 1 : 0,
    JSON.stringify(DEFAULT_OPS.restartTimes),
    DEFAULT_OPS.backupEnabled ? 1 : 0,
    JSON.stringify(DEFAULT_OPS.backupTimes),
    DEFAULT_OPS.backupRetention,
    iso(),
  );
}

export function getOpsSettings(db: DB, guildId: string): OpsSettings {
  ensureOpsRow(db, guildId);
  const row = one<OpsRow>(db, "SELECT * FROM ops_settings WHERE guild_id = ?", guildId);
  if (!row) {
    return { guildId, ...structuredClone(DEFAULT_OPS), updatedAt: iso() };
  }
  return {
    guildId,
    restartEnabled: Boolean(row.restart_enabled),
    restartTimes: parseJson<string[]>(row.restart_times, [...DEFAULT_OPS.restartTimes]),
    backupEnabled: Boolean(row.backup_enabled),
    backupTimes: parseJson<string[]>(row.backup_times, [...DEFAULT_OPS.backupTimes]),
    backupRetention: Number(row.backup_retention),
    lastRestartAt: row.last_restart_at,
    lastBackupAt: row.last_backup_at,
    updatedAt: row.updated_at,
  };
}

export function saveOpsSettings(
  db: DB,
  guildId: string,
  patch: Partial<Omit<OpsSettings, "guildId" | "updatedAt">>,
): OpsSettings {
  const current = getOpsSettings(db, guildId);
  const next = { ...current, ...patch };
  exec(
    db,
    `UPDATE ops_settings SET
      restart_enabled = ?, restart_times = ?, backup_enabled = ?, backup_times = ?,
      backup_retention = ?, updated_at = ?
    WHERE guild_id = ?`,
    next.restartEnabled ? 1 : 0,
    JSON.stringify(next.restartTimes),
    next.backupEnabled ? 1 : 0,
    JSON.stringify(next.backupTimes),
    next.backupRetention,
    iso(),
    guildId,
  );
  return getOpsSettings(db, guildId);
}

export function markOpsRun(
  db: DB,
  guildId: string,
  kind: "restart" | "backup",
  at: string = iso(),
): void {
  exec(
    db,
    kind === "restart"
      ? "UPDATE ops_settings SET last_restart_at = ? WHERE guild_id = ?"
      : "UPDATE ops_settings SET last_backup_at = ? WHERE guild_id = ?",
    at,
    guildId,
  );
}

/* ────────────────────────────── musique ───────────────────────────── */

interface MusicSettingsRow {
  enabled: number;
  inactivity_seconds: number;
  updated_at: string;
}

function ensureMusicRow(db: DB, guildId: string): void {
  ensureConfigRow(db, guildId);
  const existing = one<{ guild_id: string }>(
    db,
    "SELECT guild_id FROM music_settings WHERE guild_id = ?",
    guildId,
  );
  if (existing) return;
  exec(
    db,
    "INSERT INTO music_settings (guild_id, enabled, inactivity_seconds, updated_at) VALUES (?, ?, ?, ?)",
    guildId,
    DEFAULT_MUSIC.enabled ? 1 : 0,
    DEFAULT_MUSIC.inactivitySeconds,
    iso(),
  );
}

export function getMusicSettings(db: DB, guildId: string): MusicSettings {
  ensureMusicRow(db, guildId);
  const row = one<MusicSettingsRow>(
    db,
    "SELECT enabled, inactivity_seconds, updated_at FROM music_settings WHERE guild_id = ?",
    guildId,
  );
  if (!row) {
    return { guildId, ...structuredClone(DEFAULT_MUSIC), updatedAt: iso() };
  }
  return {
    guildId,
    enabled: Boolean(row.enabled),
    inactivitySeconds: Number(row.inactivity_seconds),
    updatedAt: row.updated_at,
  };
}

export function saveMusicSettings(
  db: DB,
  guildId: string,
  patch: Partial<Omit<MusicSettings, "guildId" | "updatedAt">>,
): MusicSettings {
  const current = getMusicSettings(db, guildId);
  const next = { ...current, ...patch };
  exec(
    db,
    "UPDATE music_settings SET enabled = ?, inactivity_seconds = ?, updated_at = ? WHERE guild_id = ?",
    next.enabled ? 1 : 0,
    next.inactivitySeconds,
    iso(),
    guildId,
  );
  return getMusicSettings(db, guildId);
}

interface MusicLogRow {
  id: number;
  guild_id: string | null;
  user_id: string | null;
  user_name: string;
  query: string;
  status: string;
  title: string | null;
  url: string | null;
  duration_seconds: number | null;
  detail: string | null;
  created_at: string;
}

function mapMusicLog(row: MusicLogRow): MusicLog {
  return {
    id: Number(row.id),
    guildId: row.guild_id,
    userId: row.user_id,
    userName: row.user_name,
    query: row.query,
    status: row.status as MusicStatus,
    title: row.title,
    url: row.url,
    durationSeconds: row.duration_seconds === null ? null : Number(row.duration_seconds),
    detail: row.detail,
    createdAt: row.created_at,
  };
}

export function addMusicLog(
  db: DB,
  input: Omit<MusicLog, "id" | "createdAt">,
): void {
  exec(
    db,
    `INSERT INTO music_logs (
      guild_id, user_id, user_name, query, status, title, url, duration_seconds, detail, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.guildId,
    input.userId,
    input.userName.slice(0, 80),
    input.query.slice(0, 300),
    input.status,
    input.title,
    input.url,
    input.durationSeconds,
    input.detail ? input.detail.slice(0, 300) : null,
    iso(),
  );
}

export function listMusicLogs(
  db: DB,
  guildId: string,
  limit = 100,
  status: MusicStatus | null = null,
): MusicLog[] {
  const rows = status
    ? all<MusicLogRow>(
        db,
        "SELECT * FROM music_logs WHERE guild_id = ? AND status = ? ORDER BY id DESC LIMIT ?",
        guildId,
        status,
        limit,
      )
    : all<MusicLogRow>(
        db,
        "SELECT * FROM music_logs WHERE guild_id = ? ORDER BY id DESC LIMIT ?",
        guildId,
        limit,
      );
  return rows.map(mapMusicLog);
}

export function musicStatusCounts(db: DB, guildId: string): Record<MusicStatus, number> {
  const rows = all<{ status: string; n: number }>(
    db,
    "SELECT status, COUNT(*) AS n FROM music_logs WHERE guild_id = ? GROUP BY status",
    guildId,
  );
  const counts: Record<MusicStatus, number> = { found: 0, adapted: 0, not_found: 0 };
  for (const row of rows) {
    if (row.status === "found" || row.status === "adapted" || row.status === "not_found") {
      counts[row.status] = Number(row.n);
    }
  }
  return counts;
}

/* ───────────────────────────── palmarès ────────────────────────────── */

export function perGameLeaderboard(db: DB, guildId: string, limit = 5): GameLeaderboard[] {
  const rows = all<{ game_key: string; players: string; winner_ids: string }>(
    db,
    "SELECT game_key, players, winner_ids FROM game_results WHERE guild_id = ? ORDER BY created_at DESC LIMIT 5000",
    guildId,
  );
  const games = new Map<string, { total: number; players: Map<string, GamePlayerScore> }>();
  for (const row of rows) {
    const entry = games.get(row.game_key) ?? { total: 0, players: new Map<string, GamePlayerScore>() };
    entry.total += 1;
    const players = parseJson<{ id: string; name: string }[]>(row.players, []);
    const winners = new Set(parseJson<string[]>(row.winner_ids, []));
    for (const player of players) {
      if (!player?.id) continue;
      const score = entry.players.get(player.id) ?? {
        userId: player.id,
        displayName: player.name || `Membre ${player.id.slice(-4)}`,
        wins: 0,
        played: 0,
      };
      if (player.name) score.displayName = player.name;
      score.played += 1;
      if (winners.has(player.id)) score.wins += 1;
      entry.players.set(player.id, score);
    }
    games.set(row.game_key, entry);
  }
  return [...games.entries()]
    .map(([gameKey, value]) => ({
      gameKey: gameKey as GameLeaderboard["gameKey"],
      total: value.total,
      players: [...value.players.values()]
        .sort(
          (a, b) =>
            b.wins - a.wins || b.played - a.played || a.displayName.localeCompare(b.displayName),
        )
        .slice(0, limit),
    }))
    .sort((a, b) => b.total - a.total);
}
