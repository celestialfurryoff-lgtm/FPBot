import type { AnnouncementPayload, BackupFile } from "@mochi/shared";
import type { ApiEnv } from "./config.js";

export interface BotChannel {
  id: string;
  name: string;
  type: number;
  parentId: string | null;
}

async function request(
  env: ApiEnv,
  path: string,
  init: RequestInit = {},
  timeoutMs = 6000,
): Promise<Response> {
  return fetch(`http://127.0.0.1:${env.internalPort}${path}`, {
    ...init,
    headers: {
      "x-internal-token": env.internalToken,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function requestJson<T>(env: ApiEnv, path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(env, path, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Le bot a répondu ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function botHealth(env: ApiEnv): Promise<boolean> {
  try {
    const health = await requestJson<{ ok: boolean }>(env, "/health");
    return Boolean(health.ok);
  } catch {
    return false;
  }
}

export async function botSendAnnouncement(
  env: ApiEnv,
  input: { guildId: string; channelId: string; payload: AnnouncementPayload },
): Promise<{ messageId: string }> {
  return requestJson(env, "/announcement", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function botWelcomeTest(
  env: ApiEnv,
  input: {
    guildId: string;
    channelId?: string;
    userId: string;
    username: string;
    avatarUrl: string;
  },
): Promise<{ messageId: string | null; channelId: string | null }> {
  return requestJson(env, "/welcome-test", { method: "POST", body: JSON.stringify(input) });
}

export async function botChannels(env: ApiEnv, guildId: string): Promise<BotChannel[]> {
  const result = await requestJson<{ channels: BotChannel[] }>(env, `/channels/${guildId}`);
  return result.channels;
}

export async function botApplySettings(env: ApiEnv, guildId: string): Promise<void> {
  await requestJson(env, "/apply-settings", {
    method: "POST",
    body: JSON.stringify({ guildId }),
  }).catch(() => undefined);
}

export async function botApplyPresence(env: ApiEnv): Promise<void> {
  await requestJson(env, "/presence/apply", { method: "POST", body: "{}" });
}

export async function botListBackups(env: ApiEnv): Promise<BackupFile[]> {
  const result = await requestJson<{ backups: BackupFile[] }>(env, "/ops/backups");
  return result.backups;
}

export async function botCreateBackup(env: ApiEnv): Promise<BackupFile> {
  const result = await requestJson<{ backup: BackupFile }>(env, "/ops/backup", {
    method: "POST",
    body: "{}",
  });
  return result.backup;
}

export async function botRestart(env: ApiEnv): Promise<void> {
  await requestJson(env, "/ops/restart", { method: "POST", body: "{}" });
}

export interface BotMusicStatus {
  connected: boolean;
  playing: string | null;
  paused: boolean;
  queued: number;
}

export async function botMusicStatus(env: ApiEnv): Promise<BotMusicStatus> {
  return requestJson(env, "/music/status");
}

export async function botPatpatGif(
  env: ApiEnv,
  input: { avatarUrl: string; style: string; speed: number; hearts: boolean },
): Promise<Buffer> {
  const response = await request(env, "/gif", {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error("Le bot n'a pas pu générer l'animation");
  return Buffer.from(await response.arrayBuffer());
}
