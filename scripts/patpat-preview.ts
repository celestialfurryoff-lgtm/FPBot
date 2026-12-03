/**
 * Générateur de test : crée un GIF patpat avec un avatar de démonstration.
 * Usage : npm run patpat:preview
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { renderPatpatGif } from "../apps/bot/src/patpat/render.js";

const style = process.argv[2] === "paw" ? "paw" : "hand";
const output = `data/patpat-preview-${style}.gif`;
mkdirSync("data", { recursive: true });
const buffer = await renderPatpatGif("https://cdn.discordapp.com/embed/avatars/0.png", {
  style,
  speed: 70,
  hearts: true,
});
writeFileSync(output, buffer);
console.log(`GIF écrit : ${output} (${Math.round(buffer.length / 1024)} Ko)`);
