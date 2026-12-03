/**
 * Initialise la base SQLite (tables + PRAGMA) sans démarrer le bot.
 * Usage : npm run db:migrate
 */
import "dotenv/config";
import { openDatabase, listGuilds } from "./index.js";

const path = process.env.DATABASE_PATH ?? "./data/mochi.db";
const db = openDatabase(path);
const guilds = listGuilds(db);
console.log(`Base prête : ${path} (${guilds.length} serveur(s) enregistré(s)).`);
