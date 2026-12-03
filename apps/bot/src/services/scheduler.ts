import { dueAnnouncements, logEvent, pruneEvents, setAnnouncementStatus, setBotStatus } from "@mochi/db";
import type { BotContext } from "../types.js";
import { sendAnnouncement } from "./announcements.js";
import { applyPresence } from "./presence.js";
import { runScheduledOps } from "./ops.js";

let tick = 0;

export async function updateBotStatus(ctx: BotContext): Promise<void> {
  if (!ctx.client.isReady()) return;
  const guilds = ctx.client.guilds.cache;
  setBotStatus(ctx.db, {
    ready: true,
    tag: ctx.client.user?.tag ?? null,
    guildCount: guilds.size,
    userCount: guilds.reduce((total, guild) => total + guild.memberCount, 0),
    uptimeSeconds: (ctx.client.uptime ?? 0) / 1000,
    ping: ctx.client.ws.ping,
  });
}

async function processQueue(ctx: BotContext): Promise<void> {
  if (!ctx.client.isReady()) return;
  const due = dueAnnouncements(ctx.db, new Date().toISOString());
  for (const announcement of due) {
    try {
      const channel = await ctx.client.channels.fetch(announcement.channelId).catch(() => null);
      if (!channel || !channel.isTextBased()) throw new Error("Salon indisponible");
      await sendAnnouncement({
        client: ctx.client,
        channelId: announcement.channelId,
        payload: announcement.payload,
      });
      setAnnouncementStatus(ctx.db, announcement.id, "sent");
      logEvent(ctx.db, "announcement", "Annonce programmée envoyée", announcement.guildId);
    } catch (error) {
      setAnnouncementStatus(ctx.db, announcement.id, "failed", (error as Error).message.slice(0, 300));
      logEvent(
        ctx.db,
        "bot.error",
        `Annonce programmée échouée : ${(error as Error).message}`,
        announcement.guildId,
      );
    }
  }
}

export function startScheduler(ctx: BotContext): () => void {
  let running = false;
  const interval = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await updateBotStatus(ctx);
      await processQueue(ctx);
      await applyPresence(ctx);
      runScheduledOps(ctx);
      tick++;
      if (tick % 180 === 0) pruneEvents(ctx.db);
    } catch (error) {
      console.error("[scheduler]", error);
    } finally {
      running = false;
    }
  }, 20_000);
  void updateBotStatus(ctx);
  return () => clearInterval(interval);
}
