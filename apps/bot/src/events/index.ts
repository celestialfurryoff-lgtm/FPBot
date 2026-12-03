import {
  ChannelType,
  Events,
  GuildScheduledEventStatus,
  type Client,
  type Guild,
} from "discord.js";
import {
  ensureGuild,
  getConfig,
  logEvent,
  markGuildLeft,
  updateGuildMeta,
} from "@mochi/db";
import type { BotContext } from "../types.js";
import { handleCommand, handleContextCommand } from "../commands/index.js";
import { handleHiddenMessage } from "../commands/hidden.js";
import { syncConfiguredGuild, syncGuild } from "../services/guilds.js";
import { welcomeNewMember } from "../services/welcome.js";
import { updateBotStatus } from "../services/scheduler.js";
import { applyPresence } from "../services/presence.js";
import { announceScheduledEvent, eventChanged } from "../services/events.js";
import { errorEmbed } from "../lib/ui.js";

const channelSyncTimers = new Map<string, NodeJS.Timeout>();

function scheduleChannelSync(client: Client, ctx: BotContext, guild: Guild): void {
  const existing = channelSyncTimers.get(guild.id);
  if (existing) clearTimeout(existing);
  channelSyncTimers.set(
    guild.id,
    setTimeout(() => {
      channelSyncTimers.delete(guild.id);
      void syncGuild(client, ctx.db, guild, false);
    }, 4000),
  );
}

export function registerEvents(client: Client, ctx: BotContext): void {
  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`[bot] connecté en tant que ${readyClient.user.tag}`);
    const guild = await syncConfiguredGuild(readyClient, ctx.db, ctx.env.guildId);
    if (!guild) {
      console.error(`[bot] le serveur configuré ${ctx.env.guildId} est introuvable`);
      logEvent(ctx.db, "bot.error", "Le bot n'est pas présent sur le serveur configuré.");
    }
    await updateBotStatus(ctx);
    await applyPresence(ctx, { force: true });
    logEvent(ctx.db, "bot.start", `${readyClient.user.tag} est en ligne`);
    try {
      const commands = (await import("../commands/register.js")).registerCommands;
      await commands(readyClient, ctx);
    } catch (error) {
      console.error("[commands] enregistrement impossible", error);
      logEvent(ctx.db, "bot.error", `Enregistrement des commandes : ${(error as Error).message}`);
    }
  });

  client.on(Events.GuildCreate, async (guild) => {
    if (guild.id !== ctx.env.guildId) {
      console.warn(`[bot] invitation refusée sur ${guild.name} : serveur non configuré`);
      await guild.leave().catch(() => undefined);
      return;
    }
    console.log(`[bot] arrivée sur ${guild.name}`);
    await syncGuild(client, ctx.db, guild);
    logEvent(ctx.db, "guild", `Arrivée sur ${guild.name}`, guild.id);
  });

  client.on(Events.GuildDelete, (guild) => {
    markGuildLeft(ctx.db, guild.id);
    logEvent(ctx.db, "guild", `Départ de ${guild.name}`, guild.id);
  });

  client.on(Events.GuildUpdate, (_oldGuild, newGuild) => {
    if (newGuild.id !== ctx.env.guildId) return;
    ensureGuild(ctx.db, {
      id: newGuild.id,
      name: newGuild.name,
      icon: newGuild.icon,
      ownerId: newGuild.ownerId,
      memberCount: newGuild.memberCount,
    });
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    if (member.guild.id !== ctx.env.guildId) return;
    updateGuildMeta(ctx.db, member.guild.id, { memberCount: member.guild.memberCount });
    await welcomeNewMember(client, ctx.db, ctx.env, member);
  });

  client.on(Events.GuildMemberRemove, (member) => {
    if (member.guild.id !== ctx.env.guildId) return;
    updateGuildMeta(ctx.db, member.guild.id, { memberCount: member.guild.memberCount });
  });

  const onChannelChange = (channel: any) => {
    if (!channel || channel.type === ChannelType.DM) return;
    const guild = "guild" in channel ? channel.guild : null;
    if (guild && guild.id === ctx.env.guildId) scheduleChannelSync(client, ctx, guild);
  };
  client.on(Events.ChannelCreate, onChannelChange);
  client.on(Events.ChannelDelete, onChannelChange);
  client.on(Events.ChannelUpdate, (_oldChannel, newChannel) => onChannelChange(newChannel));

  client.on(Events.GuildScheduledEventCreate, (event) => {
    if (event.guildId !== ctx.env.guildId) return;
    void announceScheduledEvent(client, ctx.db, ctx.env, event, "create");
  });

  client.on(Events.GuildScheduledEventUpdate, (oldEvent, newEvent) => {
    if (newEvent.guildId !== ctx.env.guildId) return;
    if (!eventChanged(oldEvent, newEvent)) return;
    const started =
      newEvent.status === GuildScheduledEventStatus.Active &&
      oldEvent?.status !== GuildScheduledEventStatus.Active;
    void announceScheduledEvent(client, ctx.db, ctx.env, newEvent, started ? "start" : "update");
  });

  client.on(Events.GuildScheduledEventDelete, (event) => {
    if (event.guildId !== ctx.env.guildId) return;
    void announceScheduledEvent(client, ctx.db, ctx.env, event, "delete");
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.guildId && interaction.guildId !== ctx.env.guildId) return;
    try {
      if (interaction.isChatInputCommand()) {
        await handleCommand(interaction, ctx);
        return;
      }
      if (interaction.isUserContextMenuCommand()) {
        await handleContextCommand(interaction, ctx);
        return;
      }
      if (interaction.isButton() || interaction.isAnySelectMenu()) {
        if (interaction.customId.startsWith("mg:")) {
          await ctx.manager.handleComponent(interaction);
        }
        return;
      }
      if (interaction.isModalSubmit() && interaction.customId.startsWith("mg:")) {
        await ctx.manager.handleModal(interaction);
      }
    } catch (error) {
      console.error("[interaction]", error);
      logEvent(
        ctx.db,
        "bot.error",
        `Interaction ${"commandName" in interaction ? interaction.commandName : interaction.type} : ${(error as Error).message}`,
        interaction.guildId,
      );
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction
          .reply({ embeds: [errorEmbed("Oups, une petite patte s'est prise dans le clavier. Réessaie 🌿")], ephemeral: true })
          .catch(() => undefined);
      }
    }
  });

  client.on(Events.MessageCreate, (message) => {
    void handleHiddenMessage(message, ctx).catch((error) =>
      console.error("[message]", error),
    );
  });

  client.on(Events.Error, (error) => {
    console.error("[client]", error);
    logEvent(ctx.db, "bot.error", error.message);
  });

  // Le nickname configuré côté dashboard est appliqué à chaque synchronisation.
  const brandingInterval = setInterval(() => {
    const guild = client.guilds.cache.get(ctx.env.guildId);
    if (!guild) return;
    const config = (() => {
      try {
        return getConfig(ctx.db, guild.id);
      } catch {
        return null;
      }
    })();
    const me = guild.members.me;
    if (config?.botNickname && me && me.nickname !== config.botNickname) {
      void me.setNickname(config.botNickname).catch(() => undefined);
    }
  }, 60_000);
  void brandingInterval;
}
