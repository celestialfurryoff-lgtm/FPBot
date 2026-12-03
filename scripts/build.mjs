/**
 * Build de production :
 *  - bot et API bundlés en CommonJS (dépendances natives laissées externes) ;
 *  - dashboard compilé par Vite dans apps/web/dist.
 */
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();

async function bundle(entry, outfile, externals) {
  await build({
    absWorkingDir: root,
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: "node",
    target: "node24",
    format: "cjs",
    sourcemap: false,
    logLevel: "info",
    external: externals,
  });
}

rmSync(resolve(root, "apps/bot/dist"), { recursive: true, force: true });
rmSync(resolve(root, "apps/api/dist"), { recursive: true, force: true });
rmSync(resolve(root, "apps/web/dist"), { recursive: true, force: true });
mkdirSync(resolve(root, "apps/bot/dist"), { recursive: true });
mkdirSync(resolve(root, "apps/api/dist"), { recursive: true });

console.log("→ Bundle du bot…");
await bundle(
  "apps/bot/src/index.ts",
  "apps/bot/dist/index.cjs",
  [
    "discord.js",
    "sharp",
    "gifenc",
    "chess.js",
    "@discordjs/voice",
    "@abdullah2993/ytdlp-nodejs",
    "libsodium-wrappers",
    "opusscript",
  ],
);

console.log("→ Bundle de l'API…");
await bundle(
  "apps/api/src/index.ts",
  "apps/api/dist/index.cjs",
  ["express", "cookie-parser", "zod"],
);

console.log("→ Build du dashboard…");
execSync("npx vite build --config apps/web/vite.config.ts", {
  cwd: root,
  stdio: "inherit",
});

console.log("✓ Build terminé.");
