import { existsSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  AudioPlayerStatus,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  generateDependencyReport,
  joinVoiceChannel,
  type AudioPlayer,
  type VoiceConnection,
} from "@discordjs/voice";
import { YtDlp } from "@abdullah2993/ytdlp-nodejs";
import { PermissionFlagsBits, type Guild, type VoiceBasedChannel } from "discord.js";
import { addMusicLog, getMusicSettings, logEvent } from "@mochi/db";
import type { MusicStatus } from "@mochi/shared";
import type { BotContext } from "../types.js";
import { normalize } from "../games/helpers.js";

interface Track {
  url: string;
  title: string;
  duration: number | null;
  requesterId: string;
  requesterName: string;
  filePath: string;
}

interface Session {
  guildId: string;
  channelId: string;
  connection: VoiceConnection;
  player: AudioPlayer;
  queue: Track[];
  history: Track[];
  current: Track | null;
  pending: Track | null;
  idleTimer: NodeJS.Timeout | null;
}

export interface PlayOutcome {
  status: MusicStatus;
  title?: string;
  url?: string;
  queued?: boolean;
  detail?: string;
}

/** Volume de lecture (0–1) : moitié du volume d'origine, la piste sortait trop fort. */
const MUSIC_VOLUME = 0.5;

const sessions = new Map<string, Session>();
let ytdlp: YtDlp | null = null;
let ytdlpChecked: boolean | null = null;

function engine(ctx: BotContext): YtDlp {
  if (!ytdlp) {
    ytdlp = new YtDlp({ binaryPath: ctx.env.ytdlpPath, ffmpegPath: ctx.env.ffmpegPath });
  }
  return ytdlp;
}

async function engineReady(ctx: BotContext): Promise<boolean> {
  if (ytdlpChecked === null) {
    try {
      ytdlpChecked = await engine(ctx).checkInstallationAsync({ ffmpeg: true });
    } catch {
      ytdlpChecked = false;
    }
    if (!ytdlpChecked) {
      console.warn("[music] yt-dlp ou ffmpeg introuvable : /play restera muet");
    }
  }
  return ytdlpChecked;
}

function musicDirectory(ctx: BotContext): string {
  return resolve(dirname(ctx.env.databasePath), "music");
}

function videoId(url: string): string {
  const match = /[?&]v=([\w-]{6,})/.exec(url) ?? /youtu\.be\/([\w-]{6,})/.exec(url);
  return match?.[1] ?? `track-${Date.now()}`;
}

/** Titre "exact" : même nom, ou le nom suivi d'un suffixe entre parenthèses / tirets. */
function isExactTitle(title: string, wanted: string): boolean {
  const candidate = normalize(title);
  if (!wanted) return false;
  if (candidate === wanted) return true;
  if (!candidate.startsWith(wanted)) return false;
  return !/^[A-Z0-9]/.test(candidate.slice(wanted.length));
}

function cleanTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().slice(0, 120);
}

async function search(ctx: BotContext, query: string): Promise<{
  status: MusicStatus;
  chosen?: { url: string; title: string; duration: number | null };
  candidates: number;
}> {
  const info = (await engine(ctx).getInfoAsync(`ytsearch8:${query}`, { flatPlaylist: true })) as unknown as {
    entries?: { url?: string; title?: string; duration?: number }[];
  };
  const entries = (info.entries ?? []).filter(
    (entry) => entry && typeof entry.url === "string" && typeof entry.title === "string",
  );
  if (entries.length === 0) return { status: "not_found", candidates: 0 };

  const wanted = normalize(query);
  const exact = entries.find((entry) => isExactTitle(entry.title!, wanted));
  const chosen = exact ?? entries[0]!;
  return {
    status: exact ? "found" : "adapted",
    chosen: {
      url: chosen.url!,
      title: cleanTitle(chosen.title!),
      duration: typeof chosen.duration === "number" ? chosen.duration : null,
    },
    candidates: entries.length,
  };
}

async function download(ctx: BotContext, url: string): Promise<string> {
  const dir = musicDirectory(ctx);
  mkdirSync(dir, { recursive: true });
  const id = videoId(url);
  const target = join(dir, `${id}.mp3`);
  if (existsSync(target)) return target;

  await engine(ctx).downloadAsync(url, {
    format: { filter: "audioonly", quality: 0, type: "mp3" },
    output: target,
    quiet: true,
    noWarnings: true,
    noPlaylist: true,
    retries: 3,
  });

  if (existsSync(target)) return target;
  // yt-dlp peut renommer légèrement selon le post-processing : on retrouve le fichier par son id.
  const match = readdirSync(dir).find((name) => name.startsWith(`${id}.`));
  if (!match) throw new Error("Fichier audio introuvable après le téléchargement");
  return join(dir, match);
}

function cleanupFiles(ctx: BotContext): void {
  const dir = musicDirectory(ctx);
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    try {
      unlinkSync(join(dir, name));
    } catch {
      /* fichier déjà supprimé ou verrouillé */
    }
  }
}

/* ───────────────────────────── session vocale ─────────────────────────── */

function sessionFor(guildId: string): Session | undefined {
  return sessions.get(guildId);
}

function clearIdle(session: Session): void {
  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }
}

function scheduleIdle(ctx: BotContext, session: Session): void {
  clearIdle(session);
  const seconds = Math.max(30, getMusicSettings(ctx.db, ctx.env.guildId).inactivitySeconds);
  session.idleTimer = setTimeout(() => {
    if (!session.current && session.queue.length === 0) {
      leave(ctx, session.guildId, `inactivité (${Math.round(seconds / 60)} min)`);
    }
  }, seconds * 1000);
  session.idleTimer.unref?.();
}

function startTrack(ctx: BotContext, session: Session, track: Track): void {
  if (!existsSync(track.filePath)) {
    console.warn("[music] fichier manquant", track.filePath);
    session.pending = null;
    session.current = null;
    scheduleIdle(ctx, session);
    return;
  }
  clearIdle(session);
  session.current = track;
  session.pending = null;
  session.history.push(track);
  if (session.history.length > 20) session.history.splice(0, session.history.length - 20);

  const resource = createAudioResource(track.filePath, { inlineVolume: true });
  resource.volume?.setVolume(MUSIC_VOLUME);
  // Écouter « error » ne consomme pas le flux ; surtout pas de listener « data »,
  // le player lit en mode « readable » et perdrait tous les paquets.
  resource.playStream.on("error", (error: Error) => {
    console.error(`[music] flux « ${track.title} » : ${error.message}`);
  });
  session.player.play(resource);

  // Trace utile quand « le bot est là mais on n'entend rien » : playbackDuration
  // augmente de 20 ms par paquet opus réellement lu par le player.
  const probe = setTimeout(() => {
    const state = session.player.state as { status: string; playbackDuration?: number };
    const read = Math.round(state.playbackDuration ?? 0);
    console.log(`[music] « ${track.title} » état=${state.status} durée lue=${read} ms`);
    if (read < 500) {
      const message =
        "le décodage audio ne produit rien : vérifie que ffmpeg est disponible pour le bot";
      console.error(`[music] ${message}`);
      logEvent(ctx.db, "music", message, ctx.env.guildId);
    }
  }, 4000);
  probe.unref?.();
}

function attachPlayer(ctx: BotContext, session: Session): void {
  session.player.on("stateChange", (previous, next) => {
    console.log(`[music] player ${previous.status} → ${next.status}`);
  });

  session.player.on(AudioPlayerStatus.Idle, () => {
    session.current = null;
    const nextTrack = session.pending ?? session.queue.shift() ?? null;
    session.pending = null;
    if (nextTrack) {
      startTrack(ctx, session, nextTrack);
      return;
    }
    scheduleIdle(ctx, session);
  });

  session.player.on("error", (error) => {
    console.error("[music] player", error);
    logEvent(ctx.db, "music", `Lecture impossible : ${error.message}`, ctx.env.guildId);
    session.current = null;
    const nextTrack = session.pending ?? session.queue.shift() ?? null;
    session.pending = null;
    if (nextTrack) startTrack(ctx, session, nextTrack);
    else scheduleIdle(ctx, session);
  });
}

let reportedDependencies = false;

function reportDependencies(): void {
  if (reportedDependencies) return;
  reportedDependencies = true;
  try {
    console.log(`[music] dépendances :\n${generateDependencyReport()}`);
  } catch {
    /* rapport indisponible */
  }
}

/** Refuse de faire semblant de jouer quand Discord refusera le son de toute façon. */
function ensureCanSpeak(channel: VoiceBasedChannel): void {
  const me = channel.guild.members.me;
  if (!me) return;
  const permissions = channel.permissionsFor(me);
  if (permissions && !permissions.has(PermissionFlagsBits.Connect)) {
    throw new Error(`il me manque la permission « Se connecter » dans <#${channel.id}>`);
  }
  if (permissions && !permissions.has(PermissionFlagsBits.Speak)) {
    throw new Error(`il me manque la permission « Parler » dans <#${channel.id}>`);
  }
  if (me.voice.serverMute) {
    throw new Error("je suis mute côté serveur — un admin doit me réactiver le micro 🎧");
  }
}

export async function joinVoice(
  ctx: BotContext,
  channel: VoiceBasedChannel,
): Promise<Session> {
  const guild = channel.guild;
  const existing = sessionFor(guild.id);
  if (existing) {
    if (existing.channelId !== channel.id) {
      existing.connection.rejoin({ channelId: channel.id, selfMute: false, selfDeaf: true });
      existing.channelId = channel.id;
    }
    return existing;
  }

  ensureCanSpeak(channel);
  reportDependencies();

  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: guild.id,
    adapterCreator: (guild as Guild).voiceAdapterCreator,
    selfDeaf: true,
  });
  await entersState(connection, VoiceConnectionStatus.Ready, 20_000);

  connection.on("stateChange", (previous, next) => {
    console.log(`[music] vocal ${previous.status} → ${next.status}`);
  });
  connection.on("error", (error) => {
    console.error(`[music] vocal : ${error.message}`);
  });
  const daveProbe = setTimeout(() => {
    const networking = (
      connection as unknown as { state?: { networking?: { state?: Record<string, unknown> } } }
    ).state?.networking?.state;
    const dave = networking?.dave as
      | { protocolVersion?: number; session?: { ready?: boolean } }
      | undefined;
    const summary = dave
      ? `v${dave.protocolVersion} prêt=${Boolean(dave.session?.ready)}`
      : "aucune session";
    console.log(`[music] réseau=${String(networking?.code)} dave=${summary}`);
  }, 3000);
  daveProbe.unref?.();

  const player = createAudioPlayer();
  connection.subscribe(player);
  const session: Session = {
    guildId: guild.id,
    channelId: channel.id,
    connection,
    player,
    queue: [],
    history: [],
    current: null,
    pending: null,
    idleTimer: null,
  };
  sessions.set(guild.id, session);
  attachPlayer(ctx, session);

  connection.on(VoiceConnectionStatus.Disconnected, () => {
    // Déconnexion volontaire (leave) : l'entrée a déjà été retirée.
    if (!sessions.has(guild.id)) return;
    sessions.delete(guild.id);
    clearIdle(session);
    try {
      connection.destroy();
    } catch {
      /* déjà détruit */
    }
  });

  scheduleIdle(ctx, session);
  logEvent(ctx.db, "music", `Connexion au salon vocal #${channel.name}`, guild.id);
  return session;
}

export function leave(ctx: BotContext, guildId: string, reason: string): boolean {
  const session = sessionFor(guildId);
  if (!session) return false;
  sessions.delete(guildId);
  clearIdle(session);
  session.queue = [];
  session.current = null;
  try {
    session.player.stop(true);
  } catch {
    /* déjà arrêté */
  }
  try {
    session.connection.destroy();
  } catch {
    /* déjà détruit */
  }
  cleanupFiles(ctx);
  logEvent(ctx.db, "music", `Déconnexion du vocal (${reason})`, guildId);
  return true;
}

export async function play(
  ctx: BotContext,
  channel: VoiceBasedChannel,
  query: string,
  requester: { id: string; name: string },
): Promise<PlayOutcome> {
  const logFailure = (status: MusicStatus, detail: string): void => {
    addMusicLog(ctx.db, {
      guildId: ctx.env.guildId,
      userId: requester.id,
      userName: requester.name,
      query,
      status,
      title: null,
      url: null,
      durationSeconds: null,
      detail: detail.slice(0, 300),
    });
  };

  if (!(await engineReady(ctx))) {
    const detail = "yt-dlp ou ffmpeg introuvable sur la machine du bot";
    logFailure("not_found", detail);
    return { status: "not_found", detail };
  }

  const session = await joinVoice(ctx, channel);

  let found: Awaited<ReturnType<typeof search>>;
  try {
    found = await search(ctx, query);
  } catch (error) {
    const detail = (error as Error).message;
    logFailure("not_found", detail);
    return { status: "not_found", detail };
  }

  if (!found.chosen) {
    logFailure("not_found", "aucun résultat YouTube");
    logEvent(ctx.db, "music", `Aucun résultat pour « ${query} »`, ctx.env.guildId);
    return { status: "not_found", detail: "aucun résultat YouTube" };
  }

  let filePath: string;
  try {
    filePath = await download(ctx, found.chosen.url);
  } catch (error) {
    const detail = (error as Error).message;
    logFailure(found.status, detail);
    logEvent(ctx.db, "music", `Téléchargement impossible : ${detail.slice(0, 120)}`, ctx.env.guildId);
    return { status: found.status, title: found.chosen.title, url: found.chosen.url, detail };
  }

  const track: Track = {
    ...found.chosen,
    requesterId: requester.id,
    requesterName: requester.name,
    filePath,
  };

  addMusicLog(ctx.db, {
    guildId: ctx.env.guildId,
    userId: requester.id,
    userName: requester.name,
    query,
    status: found.status,
    title: track.title,
    url: track.url,
    durationSeconds: track.duration,
    detail: found.status === "adapted" ? `${found.candidates} résultats, aucun nom exact` : null,
  });

  const busy = Boolean(session.current) || session.player.state.status === AudioPlayerStatus.Playing;
  if (busy) {
    session.queue.push(track);
    return { status: found.status, title: track.title, url: track.url, queued: true };
  }

  startTrack(ctx, session, track);
  return { status: found.status, title: track.title, url: track.url, queued: false };
}

export function togglePause(ctx: BotContext, guildId: string): "paused" | "playing" | "idle" {
  const session = sessionFor(guildId);
  if (!session || !session.current) return "idle";
  if (session.player.state.status === AudioPlayerStatus.Paused) {
    session.player.unpause();
    return "playing";
  }
  session.player.pause();
  return "paused";
}

export function skip(ctx: BotContext, guildId: string): boolean {
  const session = sessionFor(guildId);
  if (!session) return false;
  if (!session.current && session.queue.length === 0) return false;
  session.player.stop();
  return true;
}

export function previous(ctx: BotContext, guildId: string): boolean {
  const session = sessionFor(guildId);
  if (!session) return false;
  const last = session.history[session.history.length - 2];
  if (!last) return false;
  session.history.pop();
  session.pending = last;
  session.player.stop();
  return true;
}

export function playbackStatus(guildId: string): {
  connected: boolean;
  playing: string | null;
  paused: boolean;
  queued: number;
} {
  const session = sessionFor(guildId);
  if (!session) return { connected: false, playing: null, paused: false, queued: 0 };
  return {
    connected: true,
    playing: session.current?.title ?? null,
    paused: session.player.state.status === AudioPlayerStatus.Paused,
    queued: session.queue.length,
  };
}

export function leaveAll(ctx: BotContext): void {
  for (const guildId of [...sessions.keys()]) {
    leave(ctx, guildId, "arrêt du bot");
  }
}
