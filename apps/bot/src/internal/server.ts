import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { ChannelType, type Guild } from "discord.js";
import {
  ensureGuild,
  getBotStatus,
  getConfig,
  logEvent,
  replaceChannels,
} from "@mochi/db";
import type { AnnouncementPayload } from "@mochi/shared";
import type { BotContext } from "../types.js";
import { sendAnnouncement } from "../services/announcements.js";
import { sendWelcome } from "../services/welcome.js";
import { renderPatpatGif } from "../patpat/render.js";
import { applyGuildBranding } from "../services/branding.js";
import { applyPresence, resetPresenceCache } from "../services/presence.js";
import { createBackup, listBackups, requestRestart } from "../services/ops.js";
import { playbackStatus } from "../services/music.js";

const MAX_BODY = 2 * 1024 * 1024;

async function readJson(request: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("Corps de requête trop volumineux"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("JSON invalide"));
      }
    });
    request.on("error", reject);
  });
}

function json(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(payload);
}

function authorized(request: IncomingMessage, token: string): boolean {
  const header = request.headers["x-internal-token"];
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return false;
  const a = Buffer.from(value);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

function textChannels(guild: Guild) {
  return [...guild.channels.cache.values()]
    .filter(
      (channel) =>
        channel.type === ChannelType.GuildText ||
        channel.type === ChannelType.GuildAnnouncement,
    )
    .sort((a, b) => ("rawPosition" in a ? a.rawPosition : 0) - ("rawPosition" in b ? b.rawPosition : 0))
    .map((channel) => ({
      id: channel.id,
      name: channel.name,
      type: channel.type,
      parentId: channel.parentId,
    }));
}

export function startInternalServer(ctx: BotContext): ReturnType<typeof createServer> {
  const server = createServer(async (request, response) => {
    if (!authorized(request, ctx.env.internalToken)) {
      json(response, 401, { error: "Jeton interne invalide" });
      return;
    }

    const url = new URL(request.url ?? "/", "http://127.0.0.1");

    try {
      if (request.method === "GET" && url.pathname === "/health") {
        json(response, 200, { ok: true, ready: ctx.client.isReady() });
        return;
      }

      if (request.method === "GET" && url.pathname === "/status") {
        json(response, 200, getBotStatus(ctx.db));
        return;
      }

      if (request.method === "POST" && url.pathname === "/gif") {
        const body = await readJson(request);
        if (typeof body.avatarUrl !== "string") {
          json(response, 400, { error: "avatarUrl requis" });
          return;
        }
        const gif = await renderPatpatGif(body.avatarUrl, {
          style: body.style === "hand" ? "hand" : "paw",
          speed: Number(body.speed) || 70,
          hearts: body.hearts !== false,
        });
        response.writeHead(200, {
          "Content-Type": "image/gif",
          "Content-Length": gif.length,
          "Cache-Control": "private, max-age=120",
        });
        response.end(gif);
        return;
      }

      if (request.method === "POST" && url.pathname === "/announcement") {
        const body = await readJson(request);
        if (!body.guildId || !body.channelId || !body.payload) {
          json(response, 400, { error: "guildId, channelId et payload requis" });
          return;
        }
        const message = await sendAnnouncement({
          client: ctx.client,
          channelId: String(body.channelId),
          payload: body.payload as AnnouncementPayload,
        });
        logEvent(ctx.db, "announcement", "Annonce envoyée depuis le dashboard", String(body.guildId));
        json(response, 200, { ok: true, messageId: message.id });
        return;
      }

      if (request.method === "POST" && url.pathname === "/welcome-test") {
        const body = await readJson(request);
        const guild = ctx.client.guilds.cache.get(String(body.guildId ?? ""));
        if (!guild) {
          json(response, 404, { error: "Serveur introuvable" });
          return;
        }
        if (!body.userId || !body.username) {
          json(response, 400, { error: "userId et username requis" });
          return;
        }
        ensureGuild(ctx.db, {
          id: guild.id,
          name: guild.name,
          icon: guild.icon,
          ownerId: guild.ownerId,
          memberCount: guild.memberCount,
        });
        const config = getConfig(ctx.db, guild.id);
        const member = await guild.members.fetch(String(body.userId)).catch(() => null);
        const avatarUrl =
          typeof body.avatarUrl === "string" && body.avatarUrl
            ? body.avatarUrl
            : member?.displayAvatarURL({ extension: "png", size: 256 }) ??
              `https://cdn.discordapp.com/embed/avatars/0.png`;
        const messageId = await sendWelcome(
          ctx.client,
          ctx.db,
          ctx.env,
          guild,
          config,
          { id: String(body.userId), name: String(body.username).slice(0, 40), avatarUrl },
          { channelId: body.channelId ? String(body.channelId) : undefined, member },
        );
        json(response, 200, { ok: true, messageId, channelId: body.channelId ?? config.welcomeChannelId });
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/channels/")) {
        const guildId = url.pathname.slice("/channels/".length);
        const guild = ctx.client.guilds.cache.get(guildId) ?? (await ctx.client.guilds.fetch(guildId).catch(() => null));
        if (!guild) {
          json(response, 404, { error: "Serveur introuvable" });
          return;
        }
        const channels = textChannels(guild);
        replaceChannels(
          ctx.db,
          guild.id,
          channels.map((channel, index) => ({
            id: channel.id,
            name: channel.name,
            type: channel.type,
            position: index,
            parentId: channel.parentId,
          })),
        );
        json(response, 200, { channels });
        return;
      }

      if (request.method === "POST" && url.pathname === "/apply-settings") {
        const body = await readJson(request);
        if (body.guildId) await applyGuildBranding(ctx.client, ctx.db, String(body.guildId));
        json(response, 200, { ok: true });
        return;
      }

      if (request.method === "POST" && url.pathname === "/presence/apply") {
        resetPresenceCache();
        const result = await applyPresence(ctx, { force: true });
        json(response, 200, { ok: true, ...result });
        return;
      }

      if (request.method === "GET" && url.pathname === "/music/status") {
        json(response, 200, playbackStatus(ctx.env.guildId));
        return;
      }

      if (request.method === "GET" && url.pathname === "/ops/backups") {
        json(response, 200, { backups: listBackups(ctx) });
        return;
      }

      if (request.method === "POST" && url.pathname === "/ops/backup") {
        const backup = createBackup(ctx);
        logEvent(ctx.db, "ops", `Sauvegarde manuelle : ${backup.name}`, ctx.env.guildId);
        json(response, 200, { ok: true, backup });
        return;
      }

      if (request.method === "POST" && url.pathname === "/ops/restart") {
        requestRestart(ctx, "demandé depuis le dashboard");
        json(response, 200, { ok: true });
        return;
      }

      json(response, 404, { error: "Route inconnue" });
    } catch (error) {
      console.error("[internal]", error);
      json(response, 500, { error: (error as Error).message });
    }
  });

  server.listen(ctx.env.internalPort, "127.0.0.1", () => {
    console.log(`[internal] API locale du bot sur http://127.0.0.1:${ctx.env.internalPort}`);
  });
  return server;
}
