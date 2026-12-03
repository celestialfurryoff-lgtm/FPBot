#!/usr/bin/env node
/**
 * Superviseur du bot Mochi.
 *
 * - lance le bot (jamais `tsx watch` : sous `concurrently` son enfant ne démarre
 *   pas, le superviseur gère lui-même le rechargement) ;
 * - en mode `--dev`, relance le bot à chaque sauvegarde dans `apps/bot/src`,
 *   `packages/shared/src` et `packages/db/src` ;
 * - relance le bot quand `data/.bot-restart` apparaît (bouton du dashboard ou
 *   redémarrage planifié dans l'onglet Ops) ;
 * - relance le bot s'il s'arrête, s'il ne répond pas sur son port interne ou si
 *   ce port a disparu en cours de route ;
 * - copie toute sa sortie dans `data/bot.log` pour pouvoir diagnostiquer un
 *   démarrage raté.
 *
 * Utilisation : `npm run dev:bot` ou `npm run start:bot`.
 */
import { execFileSync, spawn } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  watch,
} from "node:fs";
import { createConnection } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dev = process.argv.includes("--dev");

/** Lit une seule clé du .env (sans jamais l'afficher). */
function envValue(key, fallback) {
  if (process.env[key]) return process.env[key].trim();
  try {
    const raw = readFileSync(resolve(root, ".env"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
      if (match && match[1] === key) return match[2].trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    /* pas de .env : valeurs par défaut */
  }
  return fallback;
}

const databasePath = resolve(root, envValue("DATABASE_PATH", "./data/mochi.db") || "./data/mochi.db");
const dataDir = dirname(databasePath);
const sentinel = envValue("RESTART_SENTINEL", "") || resolve(dataDir, ".bot-restart");
const internalPort = Number(envValue("INTERNAL_PORT", "3002"));

const LOG_MAX_BYTES = 5 * 1024 * 1024;
const STARTUP_GRACE_MS = 60_000;
const HANG_GRACE_MS = 20_000;

const tsxCli = resolve(root, "node_modules/tsx/dist/cli.mjs");
const args = dev ? [tsxCli, "apps/bot/src/index.ts"] : ["apps/bot/dist/index.cjs"];

let child = null;
let stopping = false;
let restarting = false;
let ready = false;
let spawnedAt = 0;
let lastHealthyAt = 0;
let relaunchTimer = null;
let killFallback = null;
let reloadTimer = null;
let warnedHolder = null;
let logStream = null;

/* ---------------------------------------------------------------- sortie --- */

mkdirSync(dataDir, { recursive: true });
const logPath = join(dataDir, "bot.log");

function openLog() {
  try {
    if (existsSync(logPath) && statSync(logPath).size > LOG_MAX_BYTES) {
      renameSync(logPath, `${logPath}.1`);
    }
  } catch {
    /* rotation best-effort */
  }
  try {
    return createWriteStream(logPath, { flags: "a" });
  } catch {
    return null;
  }
}

function write(stream, chunk) {
  if (stream && stream.writable) stream.write(chunk);
}

function log(line) {
  const text = `[runner] ${line}\n`;
  process.stdout.write(text);
  write(logStream, text);
}

function relay(stream) {
  stream?.on("data", (chunk) => {
    process.stdout.write(chunk);
    write(logStream, chunk);
  });
}

/* ------------------------------------------------------------------ outils -- */

function killTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      /* déjà mort */
    }
  }
  const escalation = setTimeout(() => {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      /* déjà mort */
    }
  }, 5000);
  escalation.unref?.();
}

function portOpen(port, timeoutMs = 1200) {
  return new Promise((done) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    const finish = (open) => {
      socket.destroy();
      done(open);
    };
    socket.setTimeout(timeoutMs, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function restart(reason) {
  if (stopping) return;
  if (!child) {
    start();
    return;
  }
  if (restarting) return;
  log(`redémarrage (${reason})`);
  restarting = true;
  const target = child;
  killTree(target.pid);
  // Si le processus refuse de mourir, on reprend la main quand même.
  killFallback = setTimeout(() => {
    if (child === target) {
      log("le bot ne répond pas au kill — nouvelle instance");
      child = null;
      start();
    }
  }, 8000);
  killFallback.unref?.();
}

function clearTimers() {
  if (killFallback) clearTimeout(killFallback);
  if (relaunchTimer) clearTimeout(relaunchTimer);
  killFallback = null;
  relaunchTimer = null;
}

/* ------------------------------------------------------------- démarrage --- */

function portHolder(port) {
  try {
    const out = execFileSync("netstat", ["-ano"], { encoding: "utf8" });
    for (const line of out.split(/\r?\n/)) {
      if (line.includes(`127.0.0.1:${port}`) && line.includes("LISTENING")) {
        const pid = line.trim().split(/\s+/).pop();
        if (pid && pid !== "0") return pid;
      }
    }
  } catch {
    /* netstat indisponible */
  }
  return null;
}

async function waitForPortFree(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await portOpen(internalPort))) return true;
    await new Promise((done) => setTimeout(done, 500));
  }
  return !(await portOpen(internalPort));
}

async function start() {
  if (stopping) return;
  clearTimers();
  ready = false;
  restarting = false;

  const holder = portHolder(internalPort);
  if (holder && holder !== warnedHolder) {
    warnedHolder = holder;
    log(
      `port ${internalPort} déjà utilisé par le processus ${holder} — ` +
        `arrête cet ancien bot (taskkill /PID ${holder} /T /F), j'attends qu'il se libère…`,
    );
  }
  if (holder && !(await waitForPortFree(12_000))) {
    relaunchTimer = setTimeout(start, 4000);
    return;
  }
  warnedHolder = null;

  spawnedAt = Date.now();
  lastHealthyAt = 0;

  log(`démarrage du bot ${dev ? "(dev)" : "(prod)"}…`);
  const current = spawn(process.execPath, args, {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
    detached: process.platform !== "win32",
  });
  child = current;
  relay(current.stdout);
  relay(current.stderr);

  current.on("exit", (code, signal) => {
    if (child === current) child = null;
    if (stopping) return;
    if (restarting) {
      restarting = false;
      relaunchTimer = setTimeout(start, 500);
      return;
    }
    log(`bot arrêté (${code ?? signal}) — relance dans 3 s`);
    relaunchTimer = setTimeout(start, 3000);
  });

  current.on("error", (error) => {
    log(`impossible de lancer le bot : ${error.message}`);
  });
}

/* -------------------------------------------------------------- watchdog --- */

const watchdog = setInterval(async () => {
  if (!child || stopping || restarting) return;
  const open = await portOpen(internalPort);
  if (open) {
    if (!ready) log(`bot prêt (port ${internalPort})`);
    ready = true;
    lastHealthyAt = Date.now();
    return;
  }
  const since = Date.now() - (ready ? lastHealthyAt : spawnedAt);
  if (ready && since > HANG_GRACE_MS) {
    restart(`port ${internalPort} muet depuis ${Math.round(since / 1000)} s`);
  } else if (!ready && since > STARTUP_GRACE_MS) {
    restart(`démarrage bloqué (port ${internalPort} jamais ouvert)`);
  }
}, 2000);
watchdog.unref?.();

/* ------------------------------------------------------ rechargement dev --- */

function watchSources() {
  if (!dev) return;
  const dirs = ["apps/bot/src", "packages/shared/src", "packages/db/src"]
    .map((dir) => resolve(root, dir))
    .filter((dir) => existsSync(dir));

  for (const dir of dirs) {
    try {
      watch(dir, { recursive: true }, (_event, file) => {
        if (!file || /(^|[\\/])(\.|node_modules)/.test(file)) return;
        if (!/\.(ts|mts|cts|js|mjs|json)$/.test(file)) return;
        if (reloadTimer) clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => {
          reloadTimer = null;
          restart(`modification de ${file}`);
        }, 350);
      });
    } catch (error) {
      log(`surveillance impossible sur ${dir} : ${error.message}`);
    }
  }
  log(`rechargement auto : ${dirs.map((dir) => dir.slice(root.length + 1)).join(", ")}`);
}

/* ------------------------------------------------------------ démarrage ---- */

logStream = openLog();
log(`log : ${logPath.slice(root.length + 1)}`);

// Un sentinel oublié d'un arrêt brutal ne doit pas relancer le bot en boucle.
if (existsSync(sentinel)) rmSync(sentinel, { force: true });

watchSources();
start();

const sentinelWatcher = setInterval(() => {
  if (!existsSync(sentinel)) return;
  try {
    rmSync(sentinel, { force: true });
  } catch {
    /* le bot le supprimera au prochain tour */
  }
  restart("demande du bot");
}, 1500);
sentinelWatcher.unref?.();

function shutdown(signal) {
  stopping = true;
  clearTimers();
  if (reloadTimer) clearTimeout(reloadTimer);
  log(`arrêt (${signal})`);
  killTree(child?.pid);
  write(logStream, `[runner] arrêt (${signal})\n`);
  setTimeout(() => process.exit(0), 600);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
