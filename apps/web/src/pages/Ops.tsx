import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  AlertTriangle,
  Clock,
  Database,
  HardDrive,
  Loader2,
  RotateCcw,
  ServerCog,
} from "lucide-react";
import type { BackupFile, OpsSettings } from "@mochi/shared";
import { api, type OpsInput } from "../api.js";
import type { GuildOutletContext } from "./GuildLayout.js";
import {
  EmptyState,
  Field,
  PageHeader,
  SaveBar,
  Spinner,
  Switch,
  Toast,
} from "../components/ui.js";
import { useToast } from "../hooks/useToast.js";

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseTimes(value: string): string[] | null {
  const items = value
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.some((item) => !TIME_PATTERN.test(item))) return null;
  return [...new Set(items)].sort();
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function formatDate(value: string | null): string {
  if (!value) return "jamais";
  // Les clés de planification sont locales (`AAAA-MM-JJTHH:MM`) ou ISO.
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

export default function Ops() {
  const { guild, me } = useOutletContext<GuildOutletContext>();
  const [settings, setSettings] = useState<OpsSettings | null>(null);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [botReachable, setBotReachable] = useState(true);
  const [restartTimes, setRestartTimes] = useState("");
  const [backupTimes, setBackupTimes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast, show } = useToast();

  const load = async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const response = await api.ops(guild.id);
      setSettings(response.settings);
      setBackups(response.backups);
      setBotReachable(response.botReachable);
      setRestartTimes(response.settings.restartTimes.join(", "));
      setBackupTimes(response.settings.backupTimes.join(", "));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guild.id]);

  const update = (changes: Partial<OpsSettings>) =>
    setSettings((current) => (current ? { ...current, ...changes } : current));

  const save = async () => {
    if (!settings) return;
    const restarts = parseTimes(restartTimes);
    const saves = parseTimes(backupTimes);
    if (!restarts || !saves) {
      show("Les heures doivent être au format HH:MM (ex : 05:00, 17:30)", "error");
      return;
    }
    const input: OpsInput = {
      restartEnabled: settings.restartEnabled,
      restartTimes: restarts,
      backupEnabled: settings.backupEnabled,
      backupTimes: saves,
      backupRetention: settings.backupRetention,
    };
    setSaving(true);
    try {
      const response = await api.updateOps(guild.id, input);
      setSettings(response.settings);
      setRestartTimes(response.settings.restartTimes.join(", "));
      setBackupTimes(response.settings.backupTimes.join(", "));
      show("Planification enregistrée");
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const runBackup = async () => {
    setBusy("backup");
    try {
      const response = await api.runBackup(guild.id);
      show(`Sauvegarde créée : ${response.backup.name}`);
      await load();
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const restart = async () => {
    if (!window.confirm("Redémarrer le bot maintenant ? Les parties et musique en cours sont interrompues.")) {
      return;
    }
    setBusy("restart");
    try {
      await api.restartBot(guild.id);
      show("Redémarrage demandé : le bot revient dans quelques secondes :3");
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <Spinner label="Verification des sauvegardes..." />;
  if (error || !settings) {
    return (
      <EmptyState
        icon={<ServerCog size={22} />}
        title="Impossible de charger les taches"
        text={error ?? "Réessaie dans un instant."}
      />
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="ops"
        title="Entretien de Mochi"
        subtitle="Redémarrages, BDD et sauvegardes"
        actions={
          <span className={`bot-state ${me.botStatus.ready ? "is-online" : "is-offline"}`}>
            {me.botStatus.ready ? "bot en ligne" : "bot hors ligne"}
          </span>
        }
      />

      {!botReachable ? (
        <div className="ops-warning">
          <AlertTriangle size={16} />
          <span>
            Le bot ne répond pas sur son port interne : les sauvegardes et le redémarrage sont
            indisponibles jusqu'à son retour :(
          </span>
        </div>
      ) : null}

      <div className="split-grid split-even">
        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <RotateCcw size={13} /> redémarrage
              </span>
              <h2>Un petit reboot</h2>
            </div>
            <Switch
              checked={settings.restartEnabled}
              onChange={(value) => update({ restartEnabled: value })}
              label="Redémarrage planifié"
            />
          </div>
          <Field
            label="Heures de redémarrage"
            hint="HH:MM, séparées par une virgule"
            help="Nécessite access au VPS : npm run start (le bot est relancé automatiquement)."
          >
            <input
              className="input"
              value={restartTimes}
              placeholder="05:00, 17:30"
              onChange={(event) => setRestartTimes(event.target.value)}
            />
          </Field>
          <p className="muted-note">
            <Clock size={13} /> Dernier redémarrage : <strong>{formatDate(settings.lastRestartAt)}</strong>
          </p>
          <div className="save-bar-actions">
            <button className="btn btn-secondary" onClick={() => void restart()} disabled={busy !== null}>
              {busy === "restart" ? <Loader2 size={16} className="spin" /> : <RotateCcw size={16} />}
              Redémarrer maintenant
            </button>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <Database size={13} /> sauvegardes
              </span>
              <h2>DB</h2>
            </div>
            <Switch
              checked={settings.backupEnabled}
              onChange={(value) => update({ backupEnabled: value })}
              label="Sauvegardes planifiées"
            />
          </div>
          <div className="form-row">
            <Field label="Heures de sauvegarde" hint="HH:MM, séparées par une virgule">
              <input
                className="input"
                value={backupTimes}
                placeholder="05:10"
                onChange={(event) => setBackupTimes(event.target.value)}
              />
            </Field>
            <Field label="Rétention des sauvegardes" hint="fichiers conservés" help="Les plus anciennes sont supprimées.">
              <input
                className="input"
                type="number"
                min={1}
                max={90}
                value={settings.backupRetention}
                onChange={(event) =>
                  update({
                    backupRetention: Math.max(1, Math.min(90, Number(event.target.value) || 1)),
                  })
                }
              />
            </Field>
          </div>
          <p className="muted-note">
            <Database size={13} /> Dernière sauvegarde :{" "}
            <strong>{formatDate(settings.lastBackupAt)}</strong>
          </p>
          <div className="save-bar-actions">
            <button className="btn btn-secondary" onClick={() => void runBackup()} disabled={busy !== null}>
              {busy === "backup" ? <Loader2 size={16} className="spin" /> : <HardDrive size={16} />}
              Sauvegarder maintenant
            </button>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <span className="eyebrow">
              <HardDrive size={13} /> fichiers
            </span>
            <h2>Sauvegardes sur disque</h2>
          </div>
          <span className="soft-pill">{backups.length} fichier{backups.length > 1 ? "s" : ""}</span>
        </div>
        {backups.length === 0 ? (
          <EmptyState
            icon={<Database size={20} />}
            title="Aucune sauvegarde"
            text="Lance une sauvegarde manuelle ou attends la prochaine heure planifiée."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fichier</th>
                  <th>Date</th>
                  <th>Taille</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((backup) => (
                  <tr key={backup.name}>
                    <td>
                      <code>{backup.name}</code>
                    </td>
                    <td>{formatDate(backup.createdAt)}</td>
                    <td>{formatBytes(backup.size)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted-note">
          Dossier : <code>data/backups</code> (à côté de la base). Les saves utilisent
          <code> VACUUM INTO</code>.
        </p>
      </section>

      <SaveBar
        saving={saving}
        onSave={() => void save()}
        hint="Le bot vérifie l'heure des tâches toutes les 20 secondes."
      />
      <Toast toast={toast} />
    </div>
  );
}
