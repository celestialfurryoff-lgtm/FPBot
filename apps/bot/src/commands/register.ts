import type { Client } from "discord.js";
import type { BotContext } from "../types.js";
import { commandData, contextCommandData } from "./index.js";

export async function registerCommands(client: Client, ctx: BotContext): Promise<void> {
  if (!client.application) return;
  const body = [...commandData.map((command) => command.toJSON()), contextCommandData.toJSON()];

  // Le bot est mono-serveur : on retire les éventuelles commandes globales.
  await client.application.commands.set([]).catch(() => undefined);

  const guild = await client.guilds.fetch(ctx.env.guildId).catch(() => null);
  if (!guild) {
    console.error(`[commands] serveur ${ctx.env.guildId} introuvable : commandes non enregistrées`);
    return;
  }
  await guild.commands.set(body);
  console.log(`[commands] ${body.length} commandes enregistrées sur ${guild.name} uniquement`);
}
