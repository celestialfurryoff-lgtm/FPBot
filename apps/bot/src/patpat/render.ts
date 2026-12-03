import { existsSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import gifenc from "gifenc";
import type { PatpatStyle } from "@mochi/shared";

const { GIFEncoder, quantize, applyPalette } = gifenc;

export interface PatpatOptions {
  style: PatpatStyle;
  speed: number;
  hearts: boolean;
}

const SIZE = 360;
const AVATAR = 176;
const AVATAR_X = (SIZE - AVATAR) / 2;
const AVATAR_Y = 168;
const FRAMES = 18;
const CACHE_TTL = 30 * 60 * 1000;
const CACHE_MAX = 60;

/*
 * La main classique fournie est un GIF transparent de 107 × 106 px.
 * Elle est agrandie à la taille de l'avatar, jouée trois fois, et l'avatar
 * est compressé au moment où la main arrive en bas.
 */
const HAND_ASSET = "apps/bot/assets/petpet-hand.gif";
const HAND_SCALE = 2;
const HAND_LEFT = 0;
const HAND_TOP = 88;
const HAND_OFFSETS = [-80, -35, 0, -18, -60, -80];
const SQUEEZE = [0, 0.45, 1, 0.55, 0.15, 0];
const PAT_STEP = 6;

interface HandSprite {
  frames: Buffer[];
}

let handSpritePromise: Promise<HandSprite | null> | null = null;

/** Charge une seule fois les 5 frames PNG transparentes de la main. */
async function loadHandSprite(): Promise<HandSprite | null> {
  if (!handSpritePromise) {
    handSpritePromise = (async () => {
      const assetPath = resolve(process.cwd(), HAND_ASSET);
      if (!existsSync(assetPath)) {
        console.warn(`[patpat] main introuvable : ${assetPath}`);
        return null;
      }

      const metadata = await sharp(assetPath).metadata();
      const pageCount = metadata.pages ?? 1;
      const frameWidth = metadata.width ?? 107;
      const frameHeight = metadata.height ?? 106;
      const width = Math.round(frameWidth * HAND_SCALE);
      const height = Math.round(frameHeight * HAND_SCALE);
      const frames: Buffer[] = [];

      for (let page = 0; page < pageCount; page++) {
        const frame = await sharp(assetPath, { page }).ensureAlpha().png().toBuffer();
        frames.push(
          await sharp(frame)
            .resize(width, height, { fit: "fill", kernel: "lanczos3" })
            .png()
            .toBuffer(),
        );
      }

      return { frames };
    })().catch((error: unknown) => {
      console.warn(`[patpat] impossible de charger la main : ${(error as Error).message}`);
      return null;
    });
  }
  return handSpritePromise;
}

interface CacheEntry {
  buffer: Buffer;
  createdAt: number;
}

const cache = new Map<string, CacheEntry>();

/** Petit cache mémoire : un même avatar ne se re-rend pas à chaque patpat. */
function cacheKey(avatarUrl: string, options: PatpatOptions): string {
  return `${avatarUrl}|${options.style}|${options.speed}|${options.hearts ? 1 : 0}`;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(t: number): number {
  return t * t * t;
}

/** Position verticale de la patte au fil de l'animation. */
function pawOffset(frame: number): number {
  const p = frame / (FRAMES - 1);
  if (p < 0.42) return -150 + 232 * easeOutCubic(p / 0.42);
  if (p < 0.58) return 82 + Math.sin(((p - 0.42) / 0.16) * Math.PI) * 12;
  return 82 - 232 * easeInCubic((p - 0.58) / 0.42);
}

function heart(x: number, y: number, scale: number, opacity: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})" opacity="${opacity.toFixed(2)}">
    <path d="M0 12 C-18 -2 -20 -18 -8 -20 C-2 -21 1 -16 0 -12 C1 -16 5 -21 11 -20 C23 -18 21 -2 0 12 Z" fill="#F28BA8"/>
    <circle cx="-4" cy="-13" r="2.2" fill="#FFD7E2" opacity="0.85"/>
  </g>`;
}

function sparkle(x: number, y: number, scale: number, opacity: number): string {
  return `<path d="M ${x} ${y - 7 * scale} L ${x + 2.2 * scale} ${y - 2.2 * scale} L ${x + 7 * scale} ${y} L ${x + 2.2 * scale} ${y + 2.2 * scale} L ${x} ${y + 7 * scale} L ${x - 2.2 * scale} ${y + 2.2 * scale} L ${x - 7 * scale} ${y} L ${x - 2.2 * scale} ${y - 2.2 * scale} Z" fill="#FFF6D8" opacity="${opacity.toFixed(2)}"/>`;
}

/** Fond transparent : l'animation se pose sur n'importe quel décor. */
async function transparentCanvas(): Promise<Buffer> {
  return sharp({
    create: {
      width: SIZE,
      height: SIZE,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .png()
    .toBuffer();
}

function paw(): string {
  return `<g>
    <ellipse cx="0" cy="6" rx="38" ry="33" fill="#FFE5D6" stroke="#F0B7A6" stroke-width="3"/>
    <circle cx="-32" cy="-26" r="14.5" fill="#FFE5D6" stroke="#F0B7A6" stroke-width="3"/>
    <circle cx="-11" cy="-40" r="14.5" fill="#FFE5D6" stroke="#F0B7A6" stroke-width="3"/>
    <circle cx="12" cy="-40" r="14.5" fill="#FFE5D6" stroke="#F0B7A6" stroke-width="3"/>
    <circle cx="33" cy="-25" r="14.5" fill="#FFE5D6" stroke="#F0B7A6" stroke-width="3"/>
    <ellipse cx="0" cy="6" rx="23" ry="19" fill="#F7AFC1" opacity="0.95"/>
    <circle cx="-30" cy="-24" r="7" fill="#F7AFC1" opacity="0.9"/>
    <circle cx="-10" cy="-37" r="7" fill="#F7AFC1" opacity="0.9"/>
    <circle cx="11" cy="-37" r="7" fill="#F7AFC1" opacity="0.9"/>
    <circle cx="31" cy="-23" r="7" fill="#F7AFC1" opacity="0.9"/>
  </g>`;
}

function hand(): string {
  return `<g>
    <rect x="-36" y="-8" width="72" height="74" rx="30" fill="#FFD9C4" stroke="#EDB29D" stroke-width="3"/>
    <rect x="-40" y="44" width="20" height="46" rx="10" fill="#FFD9C4" stroke="#EDB29D" stroke-width="3"/>
    <rect x="-15" y="52" width="21" height="48" rx="10.5" fill="#FFD9C4" stroke="#EDB29D" stroke-width="3"/>
    <rect x="11" y="50" width="21" height="44" rx="10.5" fill="#FFD9C4" stroke="#EDB29D" stroke-width="3"/>
    <rect x="35" y="38" width="19" height="40" rx="9.5" fill="#FFD9C4" stroke="#EDB29D" stroke-width="3"/>
    <rect x="-52" y="16" width="28" height="48" rx="14" fill="#FFD9C4" stroke="#EDB29D" stroke-width="3" transform="rotate(-28 -38 40)"/>
    <rect x="-26" y="18" width="46" height="12" rx="6" fill="#F7B5A4" opacity="0.55"/>
  </g>`;
}

function effectsOverlay(frame: number, options: PatpatOptions, vectorHand: boolean): string {
  const p = frame / (FRAMES - 1);
  const offset = pawOffset(frame);
  const rotation = -18 + Math.sin(p * Math.PI) * 8;
  const scale = 0.98;

  const hearts: string[] = [];
  if (options.hearts) {
    const pulse = Math.sin(Math.min(1, Math.max(0, (p - 0.25) / 0.7)) * Math.PI);
    hearts.push(heart(78 + Math.sin(p * 9) * 4, 236 - p * 54, 0.9, Math.max(0, pulse) * 0.85));
    hearts.push(heart(286 + Math.cos(p * 8) * 3, 208 - p * 42, 0.65, Math.max(0, pulse - 0.15) * 0.8));
    if (p > 0.35) hearts.push(heart(120, 118 - (p - 0.35) * 34, 0.55, Math.min(1, (p - 0.35) * 4) * 0.7));
  }

  const sparkles = p > 0.3
    ? sparkle(296, 246, 1, Math.min(0.9, (p - 0.3) * 3)) + sparkle(58, 168, 0.8, Math.min(0.7, (p - 0.3) * 2.4))
    : "";

  const vector = vectorHand
    ? `<g transform="translate(236 ${70 + offset}) rotate(${rotation}) scale(${scale})">
        <ellipse cx="2" cy="16" rx="44" ry="38" fill="#C9829B" opacity="0.16"/>
        ${options.style === "hand" ? hand() : paw()}
      </g>`
    : "";

  return `<svg width="${SIZE}" height="${SIZE}" xmlns="http://www.w3.org/2000/svg">
    ${hearts.join("")}
    ${sparkles}
    ${vector}
  </svg>`;
}

async function fetchAvatar(url: string): Promise<Buffer> {
  const response = await fetch(url, {
    headers: { "User-Agent": "MochiBot/1.0 (+dashboard)" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Avatar inaccessible (${response.status})`);
  const data = Buffer.from(await response.arrayBuffer());
  return sharp(data).resize(AVATAR, AVATAR, { fit: "cover" }).png().toBuffer();
}

async function fallbackAvatar(): Promise<Buffer> {
  const svg = `<svg width="${AVATAR}" height="${AVATAR}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${AVATAR}" height="${AVATAR}" fill="#F9E3EC"/>
    <g transform="translate(${AVATAR / 2} ${AVATAR / 2 + 8}) scale(1.35)" fill="#E7A7BE">
      <ellipse cx="0" cy="12" rx="28" ry="24"/>
      <circle cx="-24" cy="-18" r="11"/><circle cx="-8" cy="-29" r="11"/>
      <circle cx="9" cy="-29" r="11"/><circle cx="25" cy="-17" r="11"/>
    </g>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Compose une animation GIF : avatar du membre en cercle, patte (ou main)
 * qui descend le caresser, petits cœurs. Le rendu est mis en cache.
 */
export async function renderPatpatGif(avatarUrl: string, options: PatpatOptions): Promise<Buffer> {
  const key = cacheKey(avatarUrl, options);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.createdAt < CACHE_TTL) {
    return cached.buffer;
  }

  const speed = Math.min(160, Math.max(40, options.speed || 70));
  let avatarSource: Buffer;
  try {
    avatarSource = await fetchAvatar(avatarUrl);
  } catch {
    avatarSource = await fallbackAvatar();
  }

  const mask = Buffer.from(
    `<svg width="${AVATAR}" height="${AVATAR}"><circle cx="${AVATAR / 2}" cy="${AVATAR / 2}" r="${AVATAR / 2}" fill="#fff"/></svg>`,
  );
  const avatarCircle = await sharp(avatarSource)
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();

  const handSprite = options.style === "hand" ? await loadHandSprite() : null;
  const canvas = await transparentCanvas();
  const staticBase = handSprite
    ? null
    : await sharp(canvas)
        .composite([{ input: avatarCircle, left: AVATAR_X, top: AVATAR_Y }])
        .png()
        .toBuffer();

  const gif = GIFEncoder();

  for (let frame = 0; frame < FRAMES; frame++) {
    let base = staticBase ?? canvas;
    let handFrame: Buffer | null = null;
    let handTop = HAND_TOP;

    if (handSprite) {
      const step = frame % PAT_STEP;
      const squeeze = SQUEEZE[step] ?? 0;
      const width = Math.round(AVATAR * (1 + 0.12 * squeeze));
      const height = Math.round(AVATAR * (1 - 0.24 * squeeze));
      const squishedAvatar = await sharp(avatarCircle)
        .resize(width, height, { fit: "fill", kernel: "lanczos3" })
        .png()
        .toBuffer();

      base = await sharp(canvas)
        .composite([
          {
            input: squishedAvatar,
            left: Math.round(SIZE / 2 - width / 2),
            top: Math.round(AVATAR_Y + AVATAR - height),
          },
        ])
        .png()
        .toBuffer();
      handFrame = handSprite.frames[Math.min(step, handSprite.frames.length - 1)] ?? null;
      handTop = HAND_TOP + (HAND_OFFSETS[step] ?? 0);
    }

    let pipeline = sharp(base)
      .ensureAlpha()
      .composite([{ input: Buffer.from(effectsOverlay(frame, options, !handSprite)) }]);
    if (handFrame) {
      pipeline = pipeline.composite([{ input: handFrame, left: HAND_LEFT, top: handTop }]);
    }
    const { data } = await pipeline.raw().toBuffer({ resolveWithObject: true });

    const rgba = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

    /* GIF = transparence 1 bit : on quantifie en RGBA puis on réserve un index vide. */
    const palette = quantize(rgba, 255, {
      format: "rgba4444",
      oneBitAlpha: true,
    }) as number[][];
    const indexed = applyPalette(rgba, palette, "rgba4444");
    const transparentIndex = palette.length;
    palette.push([0, 0, 0, 0]);
    for (let i = 0, pixel = 0; i < rgba.length; i += 4, pixel++) {
      if (rgba[i + 3] < 128) indexed[pixel] = transparentIndex;
    }

    gif.writeFrame(indexed, SIZE, SIZE, {
      palette,
      delay: speed,
      repeat: 0,
      transparent: true,
      transparentIndex,
    });
  }

  gif.finish();
  const buffer = Buffer.from(gif.bytes());

  if (cache.size >= CACHE_MAX) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
    if (oldest) cache.delete(oldest[0]);
  }
  cache.set(key, { buffer, createdAt: Date.now() });
  return buffer;
}
