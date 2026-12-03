import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import {
  countActiveGames,
  countGameResults,
  countPatpats,
  countPending,
  countTemplates,
  createTemplate,
  deleteTemplate,
  enqueueAnnouncement,
  gameCounts,
  getBotStatus,
  getConfig,
  getGuild,
  getLeaderboard,
  getGameSettings,
  getMusicSettings,
  getOpsSettings,
  getPresence,
  listMusicLogs,
  musicStatusCounts,
  perGameLeaderboard,
  saveMusicSettings,
  saveOpsSettings,
  savePresence,
  listChannels,
  listEvents,
  listQueue,
  listRecentResults,
  listTemplates,
  cancelScheduled,
  saveGameSettings,
  updateConfig,
  updateTemplate,
  type DB,
  type SessionRow,
} from "@mochi/db";
import {
  GAME_DEFAULTS,
  GAME_META,
  GAME_ORDER,
  MUSIC_STATUSES,
  defaultGameSettings,
  type BackupFile,
  type GuildConfig,
  type GuildSummary,
  type MusicStatus,
} from "@mochi/shared";
import type { ApiEnv } from "./config.js";
import {
  ensureAccessToken,
  guildIconUrl,
  manageableGuilds,
  userAvatarUrl,
} from "./auth.js";
import {
  botApplyPresence,
  botApplySettings,
  botChannels,
  botCreateBackup,
  botListBackups,
  botMusicStatus,
  botPatpatGif,
  botRestart,
  botSendAnnouncement,
  botWelcomeTest,
  type BotChannel,
} from "./internal.js";
import {
  announcementSendSchema,
  configSchema,
  gameSettingsSchema,
  musicSettingsSchema,
  opsSchema,
  presenceSchema,
  templateSchema,
  templateUpdateSchema,
  welcomeTestSchema,
} from "./validation.js";

interface AuthedRequest extends Request {
  session: SessionRow;
  sessionHash: string;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const wrap =
  (handler: (req: AuthedRequest, res: Response) => Promise<unknown>): RequestHandler =>
  (request, response, next) => {
    handler(request as AuthedRequest, response).catch(next);
  };

function requireAuth(request: Request, response: Response, next: NextFunction): void {
  const authed = request as AuthedRequest;
  if (!authed.session) {
    response.status(401).json({ error: "Connexion Discord requise" });
    return;
  }
  next();
}

function parseBody<S extends z.ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(400, first ? `${first.path.join(".")} : ${first.message}` : "Données invalides");
  }
  return result.data;
}

async function channelsFor(env: ApiEnv, db: DB, guildId: string): Promise<BotChannel[]> {
  try {
    return await botChannels(env, guildId);
  } catch {
    return listChannels(db, guildId)
      .sort((a, b) => a.position - b.position)
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        type: Number(channel.type),
        parentId: channel.parent_id,
      }));
  }
}

async function assertChannels(
  env: ApiEnv,
  db: DB,
  guildId: string,
  ids: (string | null | undefined)[],
): Promise<void> {
  const wanted = ids.filter((id): id is string => Boolean(id));
  if (wanted.length === 0) return;
  const channels = await channelsFor(env, db, guildId);
  if (channels.length === 0) return;
  const known = new Set(channels.map((channel) => channel.id));
  for (const id of wanted) {
    if (!known.has(id)) throw new HttpError(400, "Ce salon n'appartient pas au serveur (ou n'est pas textuel).");
  }
}

export function createRouter(env: ApiEnv, db: DB): Router {
  const router = Router();

  const requireGuild: RequestHandler = (request, response, next) => {
    void (async () => {
      const req = request as AuthedRequest;
      const guildId = req.params.guildId;
      if (guildId !== env.guildId) {
        throw new HttpError(403, "Ce dashboard est limité à un seul serveur.");
      }
      const guild = guildId ? getGuild(db, guildId) : undefined;
      if (!guild || guild.left_at) {
        throw new HttpError(404, "Le bot n'est pas présent sur ce serveur.");
      }
      const guilds = await manageableGuilds(env, db, req.session);
      if (!guilds.some((item) => item.id === guildId)) {
        throw new HttpError(403, "Tu n'as pas la permission de gérer ce serveur.");
      }
      next();
    })().catch(next);
  };

  router.get("/me", requireAuth, wrap(async (req, res) => {
    let guilds;
    try {
      guilds = await manageableGuilds(env, db, req.session);
    } catch {
      throw new HttpError(401, "Session Discord expirée, reconnecte-toi.");
    }
    const discordGuild = guilds.find((guild) => guild.id === env.guildId);
    if (!discordGuild) {
      throw new HttpError(403, "Tu n'as pas accès au dashboard de ce serveur.");
    }
    const row = getGuild(db, env.guildId);
    if (!row || row.left_at) {
      throw new HttpError(
        409,
        "Mochi n'est pas présent sur le serveur configuré. Invite-le depuis le portail Discord, puis recharge la page.",
      );
    }
    const guild: GuildSummary = {
      id: env.guildId,
      name: row.name ?? discordGuild.name,
      iconUrl: guildIconUrl(env.guildId, row.icon ?? discordGuild.icon),
      memberCount: row.member_count ?? discordGuild.approximate_member_count ?? 0,
      botPresent: true,
      permissions: discordGuild.permissions,
    };
    res.json({
      user: {
        id: req.session.user_id,
        username: req.session.username,
        globalName: req.session.global_name,
        avatarUrl: userAvatarUrl({ id: req.session.user_id, avatar: req.session.avatar }),
      },
      guild,
      botStatus: getBotStatus(db),
    });
  }));

  router.get("/guilds/:guildId/overview", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const guild = getGuild(db, guildId)!;
    const config = getConfig(db, guildId);
    const members = Number(guild.member_count ?? 0);
    const summary: GuildSummary = {
      id: guild.id,
      name: guild.name,
      iconUrl: guildIconUrl(guild.id, guild.icon),
      memberCount: members,
      botPresent: !guild.left_at,
    };
    res.json({
      guild: summary,
      config,
      botStatus: getBotStatus(db),
      stats: {
        members,
        gamesPlayed: countGameResults(db, guildId),
        activeGames: countActiveGames(db, guildId),
        patpats: countPatpats(db, guildId),
        templates: countTemplates(db, guildId),
        scheduled: countPending(db, guildId),
      },
      leaderboard: getLeaderboard(db, guildId, 8),
      recentGames: listRecentResults(db, guildId, 6),
      events: listEvents(db, guildId, 10),
    });
  }));

  router.get("/guilds/:guildId/channels", requireAuth, requireGuild, wrap(async (req, res) => {
    const channels = await channelsFor(env, db, req.params.guildId!);
    res.json({ channels });
  }));

  router.get("/guilds/:guildId/config", requireAuth, requireGuild, wrap(async (req, res) => {
    res.json({ config: getConfig(db, req.params.guildId!) });
  }));

  router.put("/guilds/:guildId/config", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const patch = parseBody(configSchema, req.body);
    if (Object.keys(patch).length === 0) throw new HttpError(400, "Aucun réglage à enregistrer.");
    await assertChannels(env, db, guildId, [
      patch.welcomeChannelId,
      patch.announcementsChannelId,
      patch.eventChannelId,
    ]);
    const config = updateConfig(db, guildId, patch as Partial<GuildConfig>);
    await botApplySettings(env, guildId);
    res.json({ config });
  }));

  router.post("/guilds/:guildId/welcome/test", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const parsedWelcome = parseBody(welcomeTestSchema, req.body ?? {});
    const channelId = parsedWelcome.channelId;
    const config = getConfig(db, guildId);
    const target = channelId ?? config.welcomeChannelId;
    if (!target) throw new HttpError(400, "Choisis d'abord un salon de bienvenue.");
    if (channelId) await assertChannels(env, db, guildId, [channelId]);
    try {
      const result = await botWelcomeTest(env, {
        guildId,
        channelId: target,
        userId: req.session.user_id,
        username: req.session.global_name ?? req.session.username,
        avatarUrl: userAvatarUrl({ id: req.session.user_id, avatar: req.session.avatar }),
      });
      res.json({ ok: true, ...result });
    } catch (error) {
      throw new HttpError(502, `Le bot n'a pas pu envoyer le test : ${(error as Error).message}`);
    }
  }));

  router.get("/guilds/:guildId/welcome/preview.gif", requireAuth, requireGuild, wrap(async (req, res) => {
    const config = getConfig(db, req.params.guildId!);
    try {
      const gif = await botPatpatGif(env, {
        avatarUrl: userAvatarUrl({ id: req.session.user_id, avatar: req.session.avatar }),
        style: config.patpatStyle,
        speed: config.patpatSpeed,
        hearts: config.patpatHearts,
      });
      res.setHeader("Content-Type", "image/gif");
      res.setHeader("Cache-Control", "private, max-age=60");
      res.send(gif);
    } catch (error) {
      throw new HttpError(502, `Animation indisponible : ${(error as Error).message}`);
    }
  }));

  router.get("/guilds/:guildId/announcements/templates", requireAuth, requireGuild, wrap(async (req, res) => {
    res.json({ templates: listTemplates(db, req.params.guildId!) });
  }));

  router.post("/guilds/:guildId/announcements/templates", requireAuth, requireGuild, wrap(async (req, res) => {
    const input = parseBody(templateSchema, req.body);
    const template = createTemplate(db, req.params.guildId!, input);
    res.status(201).json({ template });
  }));

  router.put(
    "/guilds/:guildId/announcements/templates/:templateId",
    requireAuth,
    requireGuild,
    wrap(async (req, res) => {
      const input = parseBody(templateUpdateSchema, req.body);
      const template = updateTemplate(db, req.params.guildId!, req.params.templateId!, input);
      if (!template) throw new HttpError(404, "Modèle introuvable.");
      res.json({ template });
    }),
  );

  router.delete(
    "/guilds/:guildId/announcements/templates/:templateId",
    requireAuth,
    requireGuild,
    wrap(async (req, res) => {
      const removed = deleteTemplate(db, req.params.guildId!, req.params.templateId!);
      if (!removed) throw new HttpError(404, "Modèle introuvable.");
      res.json({ ok: true });
    }),
  );

  router.get("/guilds/:guildId/announcements/queue", requireAuth, requireGuild, wrap(async (req, res) => {
    res.json({ queue: listQueue(db, req.params.guildId!, 40) });
  }));

  router.post("/guilds/:guildId/announcements/send", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const input = parseBody(announcementSendSchema, req.body);
    await assertChannels(env, db, guildId, [input.channelId]);

    const sendAt = input.sendAt ? new Date(input.sendAt) : null;
    const shouldSchedule = !input.test && sendAt && sendAt.getTime() > Date.now() + 20_000;

    if (shouldSchedule) {
      const announcement = enqueueAnnouncement(db, {
        guildId,
        channelId: input.channelId,
        payload: input.payload,
        sendAt: sendAt.toISOString(),
      });
      res.status(201).json({ ok: true, scheduled: true, announcement });
      return;
    }

    try {
      const result = await botSendAnnouncement(env, {
        guildId,
        channelId: input.channelId,
        payload: input.payload,
      });
      res.json({ ok: true, scheduled: false, ...result });
    } catch (error) {
      throw new HttpError(502, `Le bot n'a pas pu publier l'annonce : ${(error as Error).message}`);
    }
  }));

  router.delete(
    "/guilds/:guildId/announcements/queue/:announcementId",
    requireAuth,
    requireGuild,
    wrap(async (req, res) => {
      const removed = cancelScheduled(db, req.params.guildId!, req.params.announcementId!);
      if (!removed) throw new HttpError(404, "Annonce programmée introuvable ou déjà traitée.");
      res.json({ ok: true });
    }),
  );

  router.get("/guilds/:guildId/presence", requireAuth, requireGuild, wrap(async (req, res) => {
    res.json({ presence: getPresence(db, req.params.guildId!) });
  }));

  router.put("/guilds/:guildId/presence", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const input = parseBody(presenceSchema, req.body);
    const presence = savePresence(db, guildId, {
      enabled: input.enabled,
      base: input.base,
      slots: input.slots.map((slot) => ({ ...slot, label: slot.label ?? "" })),
    });
    let applied = false;
    try {
      await botApplyPresence(env);
      applied = true;
    } catch {
      applied = false;
    }
    res.json({ presence, applied });
  }));

  router.get("/guilds/:guildId/ops", requireAuth, requireGuild, wrap(async (req, res) => {
    let backups: BackupFile[] = [];
    let botReachable = true;
    try {
      backups = await botListBackups(env);
    } catch {
      botReachable = false;
    }
    res.json({ settings: getOpsSettings(db, req.params.guildId!), backups, botReachable });
  }));

  router.put("/guilds/:guildId/ops", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const input = parseBody(opsSchema, req.body);
    const settings = saveOpsSettings(db, guildId, {
      restartEnabled: input.restartEnabled,
      restartTimes: [...new Set(input.restartTimes)].sort(),
      backupEnabled: input.backupEnabled,
      backupTimes: [...new Set(input.backupTimes)].sort(),
      backupRetention: input.backupRetention,
    });
    res.json({ settings });
  }));

  router.post("/guilds/:guildId/ops/backup", requireAuth, requireGuild, wrap(async (req, res) => {
    try {
      const backup = await botCreateBackup(env);
      res.json({ ok: true, backup });
    } catch (error) {
      throw new HttpError(502, `Sauvegarde impossible : ${(error as Error).message}`);
    }
  }));

  router.post("/guilds/:guildId/ops/restart", requireAuth, requireGuild, wrap(async (req, res) => {
    try {
      await botRestart(env);
      res.json({ ok: true });
    } catch (error) {
      throw new HttpError(502, `Redémarrage impossible : ${(error as Error).message}`);
    }
  }));

  router.get("/guilds/:guildId/music", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const raw = typeof req.query.status === "string" ? req.query.status : "";
    const status = (MUSIC_STATUSES as readonly string[]).includes(raw) ? (raw as MusicStatus) : null;
    let playback = null;
    try {
      playback = await botMusicStatus(env);
    } catch {
      playback = null;
    }
    res.json({
      settings: getMusicSettings(db, guildId),
      logs: listMusicLogs(db, guildId, 100, status),
      counts: musicStatusCounts(db, guildId),
      playback,
    });
  }));

  router.put("/guilds/:guildId/music", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const input = parseBody(musicSettingsSchema, req.body);
    const settings = saveMusicSettings(db, guildId, input);
    res.json({ settings });
  }));

  router.get("/guilds/:guildId/games", requireAuth, requireGuild, wrap(async (req, res) => {
    res.json({
      settings: getGameSettings(db, req.params.guildId!),
      defaults: GAME_DEFAULTS,
      meta: GAME_ORDER.map((key) => GAME_META[key]),
    });
  }));

  router.put("/guilds/:guildId/games", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    const input = parseBody(gameSettingsSchema, req.body);
    const next = defaultGameSettings();
    for (const entry of input.games) {
      next[entry.key] = {
        enabled: entry.enabled,
        turnSeconds: entry.turnSeconds,
        options: { ...next[entry.key].options, ...entry.options },
      };
    }
    const settings = saveGameSettings(db, guildId, next);
    res.json({ settings });
  }));

  router.get("/guilds/:guildId/games/stats", requireAuth, requireGuild, wrap(async (req, res) => {
    const guildId = req.params.guildId!;
    res.json({
      leaderboard: getLeaderboard(db, guildId, 15),
      recentGames: listRecentResults(db, guildId, 15),
      counts: gameCounts(db, guildId),
      palmares: perGameLeaderboard(db, guildId, 5),
      total: countGameResults(db, guildId),
    });
  }));

  router.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    if (error instanceof HttpError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    if (error instanceof z.ZodError) {
      response.status(400).json({ error: error.issues[0]?.message ?? "Données invalides" });
      return;
    }
    console.error("[api]", error);
    response.status(500).json({ error: "Erreur interne du serveur." });
  });

  void ensureAccessToken;
  return router;
}
