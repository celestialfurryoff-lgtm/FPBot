import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { getOpsSettings, logEvent, markOpsRun } from "@mochi/db";
import type { BackupFile } from "@mochi/shared";
import type { BotContext } from "../types.js";

export function backupsDirectory(ctx: BotContext): string {
  return resolve(dirname(ctx.env.databasePath), "backups");
}

export function listBackups(ctx: BotContext): BackupFile[] {
  const dir = backupsDirectory(ctx);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".db"))
    .map((name) => {
      const stats = statSync(join(dir, name));
      return {
        name,
        size: stats.size,
        createdAt: new Date(stats.mtimeMs).toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function pruneBackups(ctx: BotContext, retention: number): void {
  const keep = Math.max(1, Math.min(90, retention));
  for (const file of listBackups(ctx).slice(keep)) {
    try {
      unlinkSync(join(backupsDirectory(ctx), file.name));
    } catch (error) {
      console.warn("[ops] suppression backup", (error as Error).message);
    }
  }
}

/** Copie cohérente de la base (VACUUM INTO), puis purge selon la rétention. */
export function createBackup(ctx: BotContext): BackupFile {
  const dir = backupsDirectory(ctx);
  mkdirSync(dir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const name = `mochi-${stamp}.db`;
  const target = join(dir, name);
  ctx.db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);

  const settings = getOpsSettings(ctx.db, ctx.env.guildId);
  pruneBackups(ctx, settings.backupRetention);
  const stats = statSync(target);
  return { name, size: stats.size, createdAt: new Date(stats.mtimeMs).toISOString() };
}

/** Date locale au format `AAAA-MM-JJTHH:MM`, utilisée pour éviter de relancer deux fois la même minute. */
function localKey(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function clock(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Demande un redémarrage : le superviseur (`scripts/bot-runner.mjs`) relance le bot. */
export function requestRestart(ctx: BotContext, reason: string): void {
  const at = localKey();
  try {
    mkdirSync(dirname(ctx.env.restartSentinel), { recursive: true });
    writeFileSync(
      ctx.env.restartSentinel,
      JSON.stringify({ reason, at: new Date().toISOString() }),
      "utf8",
    );
  } catch (error) {
    console.error("[ops] écriture du sentinel impossible", error);
    logEvent(ctx.db, "ops", `Redémarrage impossible : ${(error as Error).message}`, ctx.env.guildId);
    return;
  }
  markOpsRun(ctx.db, ctx.env.guildId, "restart", at);
  logEvent(ctx.db, "ops", `Redémarrage demandé (${reason})`, ctx.env.guildId);
  console.log(`[ops] redémarrage demandé (${reason})`);
}

export interface ScheduledOpsReport {
  restarted: boolean;
  backup: BackupFile | null;
  error: string | null;
}

/** Appelé à chaque tick du scheduler : exécute les tâches dont l'heure correspond. */
export function runScheduledOps(ctx: BotContext): ScheduledOpsReport {
  const settings = getOpsSettings(ctx.db, ctx.env.guildId);
  const now = new Date();
  const time = clock(now);
  const key = localKey(now);
  const report: ScheduledOpsReport = { restarted: false, backup: null, error: null };

  if (settings.restartEnabled && settings.restartTimes.includes(time) && settings.lastRestartAt !== key) {
    requestRestart(ctx, `planifié à ${time}`);
    report.restarted = true;
    return report;
  }

  if (settings.backupEnabled && settings.backupTimes.includes(time) && settings.lastBackupAt !== key) {
    try {
      report.backup = createBackup(ctx);
      markOpsRun(ctx.db, ctx.env.guildId, "backup", key);
      logEvent(ctx.db, "ops", `Sauvegarde planifiée : ${report.backup.name}`, ctx.env.guildId);
      console.log(`[ops] sauvegarde ${report.backup.name}`);
    } catch (error) {
      report.error = (error as Error).message;
      logEvent(ctx.db, "ops", `Sauvegarde échouée : ${report.error}`, ctx.env.guildId);
    }
  }

  return report;
}
