/**
 * Types et constantes partagés entre le bot, l'API et le dashboard.
 * Aucun secret ni logique serveur ici : uniquement le contrat commun.
 */

/* ────────────────────────────── Identité ────────────────────────────── */

export const DEFAULT_BOT_NAME = "Mochi";
export const DEFAULT_ACCENT = "#F2A9C4";

/* ──────────────────────────────── Jeux ──────────────────────────────── */

export const GAME_KEYS = [
  "chess",
  "connect4",
  "battleship",
  "mastermind",
  "memory",
  "wordle",
  "quiz",
  "petitbac",
] as const;

export type GameKey = (typeof GAME_KEYS)[number];

export type GameMode = "solo" | "duel" | "party";

export interface GameMeta {
  key: GameKey;
  name: string;
  emoji: string;
  command: string;
  description: string;
  players: string;
  mode: GameMode;
  accent: string;
}

export const GAME_META: Record<GameKey, GameMeta> = {
  chess: {
    key: "chess",
    name: "Échecs",
    emoji: "♟️",
    command: "echecs",
    description: "Une vraie partie d'échecs, coups légaux, nulle et abandon.",
    players: "2 joueurs",
    mode: "duel",
    accent: "#9A86D8",
  },
  connect4: {
    key: "connect4",
    name: "Puissance 4",
    emoji: "🔴",
    command: "puissance4",
    description: "Aligne quatre pions avant ton adversaire.",
    players: "2 joueurs",
    mode: "duel",
    accent: "#F08A8A",
  },
  battleship: {
    key: "battleship",
    name: "Bataille navale",
    emoji: "🚢",
    command: "bataille",
    description: "Place ta flotte, puis coule celle de ton adversaire.",
    players: "2 joueurs",
    mode: "duel",
    accent: "#6FA8DC",
  },
  mastermind: {
    key: "mastermind",
    name: "Mastermind",
    emoji: "🎨",
    command: "mastermind",
    description: "Devine la combinaison de quatre couleurs en dix essais.",
    players: "1 joueur",
    mode: "solo",
    accent: "#E9A66B",
  },
  memory: {
    key: "memory",
    name: "Memory",
    emoji: "🃏",
    command: "memory",
    description: "Retrouve les huit paires de cartes cachées.",
    players: "1 joueur",
    mode: "solo",
    accent: "#8FC7A8",
  },
  wordle: {
    key: "wordle",
    name: "Mot mystère",
    emoji: "🔤",
    command: "motmystere",
    description: "Six essais pour trouver un mot français de cinq lettres.",
    players: "1 joueur",
    mode: "solo",
    accent: "#D9B45B",
  },
  quiz: {
    key: "quiz",
    name: "Quiz",
    emoji: "🧠",
    command: "quiz",
    description: "Questions de culture générale, score et classement.",
    players: "2 à 8 joueurs",
    mode: "party",
    accent: "#7FB7C9",
  },
  petitbac: {
    key: "petitbac",
    name: "Petit Bac",
    emoji: "✍️",
    command: "petitbac",
    description: "Trouve vite un mot par catégorie avec la lettre imposée.",
    players: "2 à 8 joueurs",
    mode: "party",
    accent: "#C79BD6",
  },
};

export const GAME_ORDER: GameKey[] = [...GAME_KEYS];

export interface GameSetting {
  enabled: boolean;
  turnSeconds: number;
  options: Record<string, number | string | boolean>;
}

export type GuildGameSettings = Record<GameKey, GameSetting>;

export const GAME_DEFAULTS: GuildGameSettings = {
  chess: { enabled: true, turnSeconds: 300, options: {} },
  connect4: { enabled: true, turnSeconds: 120, options: {} },
  battleship: { enabled: true, turnSeconds: 120, options: {} },
  mastermind: { enabled: true, turnSeconds: 0, options: { attempts: 10 } },
  memory: { enabled: true, turnSeconds: 0, options: { pairs: 8 } },
  wordle: { enabled: true, turnSeconds: 0, options: { attempts: 6 } },
  quiz: { enabled: true, turnSeconds: 20, options: { questions: 5 } },
  petitbac: { enabled: true, turnSeconds: 60, options: { rounds: 3 } },
};

export function defaultGameSettings(): GuildGameSettings {
  return structuredClone(GAME_DEFAULTS);
}

/* ─────────────────────────── Configuration ─────────────────────────── */

export type PatpatStyle = "paw" | "hand";

export interface GuildConfig {
  guildId: string;
  welcomeEnabled: boolean;
  welcomeChannelId: string | null;
  welcomeMessage: string;
  welcomeDm: boolean;
  patpatStyle: PatpatStyle;
  patpatSpeed: number;
  patpatHearts: boolean;
  patpatResponses: string[];
  patpatCooldownSeconds: number;
  announcementsChannelId: string | null;
  eventChannelId: string | null;
  eventsEnabled: boolean;
  eventMessage: string;
  embedColor: string;
  footerText: string | null;
  botNickname: string | null;
  updatedAt: string;
}

export const DEFAULT_WELCOME_MESSAGE =
  "Bienvenue {user} ! 🐾\nPose tes affaires, il y a un plaid tout chaud et un cookie qui t'attendent. On est {count} maintenant.";

export const DEFAULT_EVENT_MESSAGE =
  "Un nouvel événement arrive ! 🐾 {event} — {date}\n{link}";

export const DEFAULT_PATPAT_RESPONSES = [
  "{author} fait un gros patpat tout doux à {target} 🐾",
  "Paf. {target} reçoit un patpat de {author}, et un deuxième pour la route ✨",
  "{author} sort sa patte la plus douce pour {target} 🐾",
  "Petit patpat timide de {author} pour {target}… puis un plus gros 🐾",
  "{target} est officiellement adopté·e par les patpats de {author} 🌸",
];

export const DEFAULT_CONFIG: Omit<GuildConfig, "guildId" | "updatedAt"> = {
  welcomeEnabled: true,
  welcomeChannelId: null,
  welcomeMessage: DEFAULT_WELCOME_MESSAGE,
  welcomeDm: false,
  patpatStyle: "hand",
  patpatSpeed: 70,
  patpatHearts: true,
  patpatResponses: DEFAULT_PATPAT_RESPONSES,
  patpatCooldownSeconds: 8,
  announcementsChannelId: null,
  eventChannelId: null,
  eventsEnabled: true,
  eventMessage: DEFAULT_EVENT_MESSAGE,
  embedColor: "#F2A9C4",
  footerText: null,
  botNickname: null,
};

export interface WelcomePlaceholders {
  user: string;
  username: string;
  server: string;
  count: number;
}

/* ──────────────────────────── Annonces ─────────────────────────────── */

export interface EmbedField {
  name: string;
  value: string;
  inline: boolean;
}

export interface LinkButton {
  label: string;
  url: string;
  emoji?: string;
}

export type MentionMode = "none" | "everyone" | "here";

export interface AnnouncementPayload {
  title: string;
  description: string;
  color: string;
  imageUrl: string;
  thumbnailUrl: string;
  footer: string;
  footerIconUrl: string;
  author: string;
  fields: EmbedField[];
  buttons: LinkButton[];
  mention: MentionMode;
  timestamp: boolean;
}

export const ANNOUNCEMENT_LIMITS = {
  title: 256,
  description: 4096,
  footer: 2048,
  author: 256,
  fields: 25,
  fieldName: 256,
  fieldValue: 1024,
  buttons: 10,
  buttonLabel: 80,
} as const;

export function emptyAnnouncement(): AnnouncementPayload {
  return {
    title: "",
    description: "",
    color: DEFAULT_ACCENT,
    imageUrl: "",
    thumbnailUrl: "",
    footer: "",
    footerIconUrl: "",
    author: "",
    fields: [],
    buttons: [],
    mention: "none",
    timestamp: false,
  };
}

export interface AnnouncementTemplate {
  id: string;
  guildId: string;
  name: string;
  payload: AnnouncementPayload;
  createdAt: string;
  updatedAt: string;
}

export type AnnouncementStatus = "pending" | "sent" | "failed" | "canceled";

export interface ScheduledAnnouncement {
  id: string;
  guildId: string;
  channelId: string;
  payload: AnnouncementPayload;
  sendAt: string;
  status: AnnouncementStatus;
  error: string | null;
  createdAt: string;
  sentAt: string | null;
}

/* ───────────────────────────── Discord ─────────────────────────────── */

export interface DiscordUser {
  id: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
}

export interface GuildSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  memberCount: number;
  botPresent: boolean;
  permissions?: string;
}

export interface BotStatus {
  ready: boolean;
  tag: string | null;
  guildCount: number;
  userCount: number;
  uptimeSeconds: number;
  ping: number;
  updatedAt: string | null;
}

export type BotEventType =
  | "bot.start"
  | "bot.error"
  | "welcome"
  | "patpat"
  | "game"
  | "announcement"
  | "event"
  | "guild"
  | "ops"
  | "music";

export interface BotEvent {
  id: number;
  guildId: string | null;
  type: BotEventType;
  message: string;
  createdAt: string;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
}

export interface GameResultSummary {
  id: string;
  gameKey: GameKey;
  players: PlayerSnapshot[];
  winnerIds: string[];
  outcome: string;
  detail: string | null;
  durationSeconds: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  userId: string;
  displayName?: string;
  gamesPlayed: number;
  gamesWon: number;
  patpatsGiven: number;
  patpatsReceived: number;
  quizPoints: number;
}

export interface GuildOverview {
  guild: GuildSummary;
  config: GuildConfig;
  botStatus: BotStatus;
  stats: {
    members: number;
    gamesPlayed: number;
    activeGames: number;
    patpats: number;
    templates: number;
    scheduled: number;
  };
  leaderboard: LeaderboardEntry[];
  recentGames: GameResultSummary[];
  events: BotEvent[];
}

/* ────────────────────────────── présence ───────────────────────────── */

export const PRESENCE_STATUSES = ["online", "idle", "dnd", "invisible"] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];

export const PRESENCE_ACTIVITIES = ["custom", "playing", "listening", "watching", "competing"] as const;
export type PresenceActivity = (typeof PRESENCE_ACTIVITIES)[number];

export interface PresenceProfile {
  status: PresenceStatus;
  activity: PresenceActivity;
  name: string;
  details: string;
  state: string;
  url: string;
  largeImage: string;
  largeText: string;
  smallImage: string;
  smallText: string;
}

export const PRESENCE_LIMITS = {
  name: 128,
  details: 128,
  state: 128,
  url: 512,
  image: 512,
  text: 128,
  label: 60,
  slots: 80,
} as const;

export const DEFAULT_PRESENCE: PresenceProfile = {
  status: "online",
  activity: "custom",
  name: "Mochi",
  details: "",
  state: "des patpats plein la poche 🐾",
  url: "",
  largeImage: "",
  largeText: "",
  smallImage: "",
  smallText: "",
};

export interface PresenceSlot {
  id: string;
  /** 0 = dimanche, 1 = lundi … 6 = samedi */
  weekday: number;
  /** Minutes depuis minuit (0–1439). */
  startMinute: number;
  endMinute: number;
  label: string;
  enabled: boolean;
  profile: PresenceProfile;
  createdAt?: string;
}

export interface PresenceConfig {
  guildId: string;
  enabled: boolean;
  base: PresenceProfile;
  slots: PresenceSlot[];
  updatedAt: string;
}

export const WEEKDAYS = [
  "Dimanche",
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi",
] as const;

export function formatMinute(minute: number): string {
  const safe = Math.max(0, Math.min(1439, Math.round(minute)));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

/* ─────────────────────── ops (redémarrage / backups) ───────────────── */

export interface OpsSettings {
  guildId: string;
  restartEnabled: boolean;
  restartTimes: string[];
  backupEnabled: boolean;
  backupTimes: string[];
  backupRetention: number;
  lastRestartAt: string | null;
  lastBackupAt: string | null;
  updatedAt: string;
}

export const DEFAULT_OPS: Omit<OpsSettings, "guildId" | "updatedAt"> = {
  restartEnabled: false,
  restartTimes: ["05:00"],
  backupEnabled: true,
  backupTimes: ["05:10"],
  backupRetention: 7,
  lastRestartAt: null,
  lastBackupAt: null,
};

export interface BackupFile {
  name: string;
  size: number;
  createdAt: string;
}

/* ────────────────────────────── musique ────────────────────────────── */

export const MUSIC_STATUSES = ["found", "adapted", "not_found"] as const;
export type MusicStatus = (typeof MUSIC_STATUSES)[number];

export const MUSIC_STATUS_LABELS: Record<MusicStatus, string> = {
  found: "Trouvée",
  adapted: "Adaptée",
  not_found: "Non trouvée",
};

export interface MusicSettings {
  guildId: string;
  enabled: boolean;
  inactivitySeconds: number;
  updatedAt: string;
}

export const DEFAULT_MUSIC: Omit<MusicSettings, "guildId" | "updatedAt"> = {
  enabled: true,
  inactivitySeconds: 180,
};

export interface MusicLog {
  id: number;
  guildId: string | null;
  userId: string | null;
  userName: string;
  query: string;
  status: MusicStatus;
  title: string | null;
  url: string | null;
  durationSeconds: number | null;
  detail: string | null;
  createdAt: string;
}

/* ───────────────────────────── palmarès ────────────────────────────── */

export interface GamePlayerScore {
  userId: string;
  displayName: string;
  wins: number;
  played: number;
}

export interface GameLeaderboard {
  gameKey: GameKey;
  total: number;
  players: GamePlayerScore[];
}

/* ────────────────────────────── Helpers ────────────────────────────── */

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value);
}

export function avatarUrl(guildId: string | null, userId: string, hash: string | null): string | null {
  if (!hash) return null;
  return guildId
    ? `https://cdn.discordapp.com/guilds/${guildId}/users/${userId}/avatars/${hash}.png?size=128`
    : `https://cdn.discordapp.com/avatars/${userId}/${hash}.png?size=128`;
}

export function formatPlaceholders(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

export function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}
