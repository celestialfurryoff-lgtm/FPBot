/**
 * Build de l'API pour Vercel (service `api`) : un seul fichier ESM autonome,
 * dépendances comprises, pour que la fonction n'ait pas besoin de node_modules.
 * Le build maison complet reste `scripts/build.mjs`.
 */
import { build } from "esbuild";
import { mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const outdir = fileURLToPath(new URL("../apps/api/dist", import.meta.url));

rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });

await build({
  absWorkingDir: root,
  entryPoints: ["apps/api/src/index.ts"],
  outfile: `${outdir}/server.mjs`,
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  // express et ses dépendances CJS font des `require()` dynamiques : on leur
  // fournit un vrai require, sinon esbuild lève "Dynamic require ... not supported".
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
  },
  sourcemap: false,
  logLevel: "info",
});

console.log("✓ API bundlée dans apps/api/dist/server.mjs");
