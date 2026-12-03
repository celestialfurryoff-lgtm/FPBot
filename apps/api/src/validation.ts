import { z } from "zod";
import {
  ANNOUNCEMENT_LIMITS,
  GAME_KEYS,
  PRESENCE_ACTIVITIES,
  PRESENCE_LIMITS,
  PRESENCE_STATUSES,
} from "@mochi/shared";

const httpUrl = z
  .string()
  .url()
  .refine((value) => /^https?:\/\//i.test(value), "URL http(s) attendue");
const optionalUrl = z.union([z.literal(""), httpUrl]);
const channelId = z.union([z.null(), z.string().regex(/^\d{5,25}$/, "Identifiant de salon invalide")]);
const snowflake = z.string().regex(/^\d{5,25}$/, "Identifiant Discord invalide");

export const payloadSchema = z
  .object({
    title: z.string().max(ANNOUNCEMENT_LIMITS.title).default(""),
    description: z.string().max(ANNOUNCEMENT_LIMITS.description).default(""),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur hexadécimale attendue").default("#F2A9C4"),
    imageUrl: optionalUrl.default(""),
    thumbnailUrl: optionalUrl.default(""),
    footer: z.string().max(ANNOUNCEMENT_LIMITS.footer).default(""),
    footerIconUrl: optionalUrl.default(""),
    author: z.string().max(ANNOUNCEMENT_LIMITS.author).default(""),
    fields: z
      .array(
        z.object({
          name: z.string().min(1).max(ANNOUNCEMENT_LIMITS.fieldName),
          value: z.string().min(1).max(ANNOUNCEMENT_LIMITS.fieldValue),
          inline: z.boolean().default(false),
        }),
      )
      .max(ANNOUNCEMENT_LIMITS.fields)
      .default([]),
    buttons: z
      .array(
        z.object({
          label: z.string().min(1).max(ANNOUNCEMENT_LIMITS.buttonLabel),
          url: httpUrl,
          emoji: z.string().max(64).optional(),
        }),
      )
      .max(ANNOUNCEMENT_LIMITS.buttons)
      .default([]),
    mention: z.enum(["none", "everyone", "here"]).default("none"),
    timestamp: z.boolean().default(false),
  })
  .strict();

export const templateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    payload: payloadSchema,
  })
  .strict();

export const templateUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    payload: payloadSchema.optional(),
  })
  .strict();

export const configSchema = z
  .object({
    welcomeEnabled: z.boolean().optional(),
    welcomeChannelId: channelId.optional(),
    welcomeMessage: z.string().trim().min(1).max(1900).optional(),
    welcomeDm: z.boolean().optional(),
    patpatStyle: z.enum(["paw", "hand"]).optional(),
    patpatSpeed: z.number().int().min(40).max(160).optional(),
    patpatHearts: z.boolean().optional(),
    patpatResponses: z.array(z.string().trim().min(1).max(300)).min(1).max(12).optional(),
    patpatCooldownSeconds: z.number().int().min(0).max(120).optional(),
    announcementsChannelId: channelId.optional(),
    eventChannelId: channelId.optional(),
    eventsEnabled: z.boolean().optional(),
    eventMessage: z.string().trim().min(1).max(1900).optional(),
    embedColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    footerText: z.union([z.null(), z.string().max(200)]).optional(),
    botNickname: z.union([z.null(), z.string().trim().max(32)]).optional(),
  });

export const announcementSendSchema = z
  .object({
    channelId: snowflake,
    payload: payloadSchema,
    sendAt: z.string().datetime({ offset: true }).optional(),
    test: z.boolean().optional(),
  })
  .strict();

export const gameSettingsSchema = z
  .object({
    games: z
      .array(
        z.object({
          key: z.enum(GAME_KEYS),
          enabled: z.boolean(),
          turnSeconds: z.number().int().min(0).max(3600),
          options: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).default({}),
        }),
      )
      .length(GAME_KEYS.length),
  })
  .strict();

export const welcomeTestSchema = z
  .object({
    channelId: z.union([z.string().regex(/^\d{5,25}$/), z.null()]).optional(),
  })
  .strict();

const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure attendue au format HH:MM");

const presenceProfileSchema = z
  .object({
    status: z.enum(PRESENCE_STATUSES),
    activity: z.enum(PRESENCE_ACTIVITIES),
    name: z.string().max(PRESENCE_LIMITS.name),
    details: z.string().max(PRESENCE_LIMITS.details),
    state: z.string().max(PRESENCE_LIMITS.state),
    url: z.union([z.literal(""), httpUrl]).default(""),
    largeImage: z.string().max(PRESENCE_LIMITS.image).default(""),
    largeText: z.string().max(PRESENCE_LIMITS.text).default(""),
    smallImage: z.string().max(PRESENCE_LIMITS.image).default(""),
    smallText: z.string().max(PRESENCE_LIMITS.text).default(""),
  })
  .strict();

export const presenceSchema = z
  .object({
    enabled: z.boolean(),
    base: presenceProfileSchema,
    slots: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            weekday: z.number().int().min(0).max(6),
            startMinute: z.number().int().min(0).max(1439),
            endMinute: z.number().int().min(0).max(1439),
            label: z.string().max(PRESENCE_LIMITS.label).default(""),
            enabled: z.boolean().default(true),
            profile: presenceProfileSchema,
          })
          .strict()
          .refine((slot) => slot.endMinute > slot.startMinute, {
            message: "L'heure de fin doit suivre l'heure de début",
            path: ["endMinute"],
          }),
      )
      .max(PRESENCE_LIMITS.slots),
  })
  .strict();

export const opsSchema = z
  .object({
    restartEnabled: z.boolean(),
    restartTimes: z.array(timeOfDay).max(24),
    backupEnabled: z.boolean(),
    backupTimes: z.array(timeOfDay).max(24),
    backupRetention: z.number().int().min(1).max(90),
  })
  .strict();

export const musicSettingsSchema = z
  .object({
    enabled: z.boolean(),
    inactivitySeconds: z.number().int().min(60).max(3600),
  })
  .strict();
