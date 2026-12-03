import type {
  AnnouncementPayload,
  AnnouncementTemplate,
  BackupFile,
  BotStatus,
  DiscordUser,
  GameLeaderboard,
  GameMeta,
  GameResultSummary,
  GuildConfig,
  GuildGameSettings,
  GuildOverview,
  GuildSummary,
  LeaderboardEntry,
  MusicLog,
  MusicSettings,
  MusicStatus,
  OpsSettings,
  PresenceConfig,
  PresenceProfile,
  PresenceSlot,
  ScheduledAnnouncement,
} from "@mochi/shared";

/**
 * Base de l'API. Vide en développement (le proxy Vite relaie `/api`),
 * absolue quand le dashboard est hébergé ailleurs que l'API (ex. Vercel).
 */
export const API_BASE = (import.meta.env.VITE_API_URL ?? "").trim().replace(/\/+$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE}/api${path}`;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface MeResponse {
  user: DiscordUser;
  guild: GuildSummary;
  botStatus: BotStatus;
}

export interface GuildChannel {
  id: string;
  name: string;
  type: number;
  parentId: string | null;
}

export interface GameSettingsResponse {
  settings: GuildGameSettings;
  defaults: GuildGameSettings;
  meta: GameMeta[];
}

export interface GameStatsResponse {
  leaderboard: LeaderboardEntry[];
  recentGames: GameResultSummary[];
  counts: { key: keyof GuildGameSettings; count: number }[];
  palmares: GameLeaderboard[];
  total: number;
}

export interface PlaybackState {
  connected: boolean;
  playing: string | null;
  paused: boolean;
  queued: number;
}

export interface PresenceInput {
  enabled: boolean;
  base: PresenceProfile;
  slots: PresenceSlot[];
}

export interface OpsInput {
  restartEnabled: boolean;
  restartTimes: string[];
  backupEnabled: boolean;
  backupTimes: string[];
  backupRetention: number;
}

export interface MusicResponse {
  settings: MusicSettings;
  logs: MusicLog[];
  counts: Record<MusicStatus, number>;
  playback: PlaybackState | null;
}

export interface GameSettingInput {
  key: keyof GuildGameSettings;
  enabled: boolean;
  turnSeconds: number;
  options: Record<string, number | string | boolean>;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(apiUrl(path), {
    credentials: "include",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
    ...init,
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const error = (data as { error?: string } | null)?.error ?? `Erreur ${response.status}`;
    throw new ApiError(error, response.status);
  }
  return data as T;
}

export const api = {
  me: () => request<MeResponse>("/me"),
  logout: () => request<{ ok: boolean }>("/auth/logout", { method: "POST" }),

  overview: (guildId: string) => request<GuildOverview>(`/guilds/${guildId}/overview`),
  channels: (guildId: string) =>
    request<{ channels: GuildChannel[] }>(`/guilds/${guildId}/channels`),
  config: (guildId: string) => request<{ config: GuildConfig }>(`/guilds/${guildId}/config`),
  updateConfig: (guildId: string, patch: Partial<GuildConfig>) =>
    request<{ config: GuildConfig }>(`/guilds/${guildId}/config`, {
      method: "PUT",
      body: JSON.stringify(patch),
    }),
  testWelcome: (guildId: string, channelId: string | null) =>
    request<{ ok: boolean; messageId: string | null; channelId: string | null }>(
      `/guilds/${guildId}/welcome/test`,
      { method: "POST", body: JSON.stringify({ channelId }) },
    ),
  welcomePreviewUrl: (guildId: string, version: string) =>
    apiUrl(`/guilds/${guildId}/welcome/preview.gif?v=${encodeURIComponent(version)}`),

  templates: (guildId: string) =>
    request<{ templates: AnnouncementTemplate[] }>(
      `/guilds/${guildId}/announcements/templates`,
    ),
  createTemplate: (guildId: string, name: string, payload: AnnouncementPayload) =>
    request<{ template: AnnouncementTemplate }>(
      `/guilds/${guildId}/announcements/templates`,
      { method: "POST", body: JSON.stringify({ name, payload }) },
    ),
  updateTemplate: (guildId: string, id: string, name: string, payload: AnnouncementPayload) =>
    request<{ template: AnnouncementTemplate }>(
      `/guilds/${guildId}/announcements/templates/${id}`,
      { method: "PUT", body: JSON.stringify({ name, payload }) },
    ),
  deleteTemplate: (guildId: string, id: string) =>
    request<{ ok: boolean }>(`/guilds/${guildId}/announcements/templates/${id}`, {
      method: "DELETE",
    }),
  queue: (guildId: string) =>
    request<{ queue: ScheduledAnnouncement[] }>(
      `/guilds/${guildId}/announcements/queue`,
    ),
  sendAnnouncement: (
    guildId: string,
    input: { channelId: string; payload: AnnouncementPayload; sendAt?: string; test?: boolean },
  ) =>
    request<{
      ok: boolean;
      scheduled: boolean;
      messageId?: string;
      announcement?: ScheduledAnnouncement;
    }>(`/guilds/${guildId}/announcements/send`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  cancelAnnouncement: (guildId: string, id: string) =>
    request<{ ok: boolean }>(`/guilds/${guildId}/announcements/queue/${id}`, {
      method: "DELETE",
    }),

  games: (guildId: string) => request<GameSettingsResponse>(`/guilds/${guildId}/games`),
  updateGames: (guildId: string, games: GameSettingInput[]) =>
    request<{ settings: GuildGameSettings }>(`/guilds/${guildId}/games`, {
      method: "PUT",
      body: JSON.stringify({ games }),
    }),
  gameStats: (guildId: string) =>
    request<GameStatsResponse>(`/guilds/${guildId}/games/stats`),

  presence: (guildId: string) =>
    request<{ presence: PresenceConfig }>(`/guilds/${guildId}/presence`),
  updatePresence: (guildId: string, input: PresenceInput) =>
    request<{ presence: PresenceConfig; applied: boolean }>(`/guilds/${guildId}/presence`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),

  ops: (guildId: string) =>
    request<{ settings: OpsSettings; backups: BackupFile[]; botReachable: boolean }>(
      `/guilds/${guildId}/ops`,
    ),
  updateOps: (guildId: string, input: OpsInput) =>
    request<{ settings: OpsSettings }>(`/guilds/${guildId}/ops`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  runBackup: (guildId: string) =>
    request<{ ok: boolean; backup: BackupFile }>(`/guilds/${guildId}/ops/backup`, {
      method: "POST",
    }),
  restartBot: (guildId: string) =>
    request<{ ok: boolean }>(`/guilds/${guildId}/ops/restart`, { method: "POST" }),

  music: (guildId: string, status: MusicStatus | null = null) =>
    request<MusicResponse>(
      `/guilds/${guildId}/music${status ? `?status=${encodeURIComponent(status)}` : ""}`,
    ),
  updateMusic: (guildId: string, input: { enabled: boolean; inactivitySeconds: number }) =>
    request<{ settings: MusicSettings }>(`/guilds/${guildId}/music`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
};
