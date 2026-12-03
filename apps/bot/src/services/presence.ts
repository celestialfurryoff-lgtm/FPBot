import { ActivityType } from "discord.js";
import { getPresence, presenceAt } from "@mochi/db";
import type { PresenceProfile } from "@mochi/shared";
import type { BotContext } from "../types.js";

const ACTIVITY_TYPES: Record<PresenceProfile["activity"], ActivityType> = {
  custom: ActivityType.Custom,
  playing: ActivityType.Playing,
  listening: ActivityType.Listening,
  watching: ActivityType.Watching,
  competing: ActivityType.Competing,
};

let lastKey = "";
let lastLabel: string | null = null;

function activitiesFor(profile: PresenceProfile) {
  const name = profile.name.trim();
  const state = profile.state.trim();
  const details = profile.details.trim();
  if (!name && !state && !details) return [];

  if (profile.activity === "custom") {
    return [
      {
        name: "Custom Status",
        type: ActivityType.Custom,
        state: (state || name).slice(0, 128),
      },
    ];
  }

  const activity: Record<string, unknown> = {
    name: (name || details || state).slice(0, 128),
    type: ACTIVITY_TYPES[profile.activity],
  };
  if (details) activity.details = details.slice(0, 128);
  if (state) activity.state = state.slice(0, 128);

  const assets: Record<string, string> = {};
  if (profile.largeImage) assets.largeImage = profile.largeImage;
  if (profile.largeText) assets.largeText = profile.largeText;
  if (profile.smallImage) assets.smallImage = profile.smallImage;
  if (profile.smallText) assets.smallText = profile.smallText;
  if (Object.keys(assets).length > 0) activity.assets = assets;

  return [activity];
}

/**
 * Applique la présence active (créneau de l'emploi du temps, sinon présence de base).
 * Idempotent : ne renvoie rien à Discord si le profil n'a pas changé.
 */
export async function applyPresence(
  ctx: BotContext,
  options: { force?: boolean } = {},
): Promise<{ applied: boolean; label: string | null }> {
  if (!ctx.client.isReady() || !ctx.client.user) return { applied: false, label: null };

  const presence = getPresence(ctx.db, ctx.env.guildId);
  const active = presenceAt(presence);
  const profile = presence.enabled ? active.profile : null;
  const label = presence.enabled ? active.label : null;

  const payload = profile
    ? { status: profile.status, activities: activitiesFor(profile) as never[] }
    : { status: "online" as const, activities: [] as never[] };

  const key = JSON.stringify(payload);
  if (!options.force && key === lastKey) return { applied: false, label };

  try {
    await ctx.client.user.setPresence(payload);
    lastKey = key;
  } catch (error) {
    console.error("[presence] setPresence", error);
    return { applied: false, label };
  }

  if (label !== lastLabel) {
    lastLabel = label;
    console.log(`[presence] ${label ? `créneau « ${label} »` : "présence de base"}`);
  }
  return { applied: true, label };
}

/** Force la réapplication au prochain tick (après un enregistrement depuis le dashboard). */
export function resetPresenceCache(): void {
  lastKey = "";
  lastLabel = null;
}
