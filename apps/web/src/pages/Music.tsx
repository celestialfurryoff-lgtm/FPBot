import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  Clock,
  ListMusic,
  Loader2,
  Music as MusicIcon,
  Pause,
  Play,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  MUSIC_STATUS_LABELS,
  MUSIC_STATUSES,
  type MusicLog,
  type MusicSettings,
  type MusicStatus,
} from "@mochi/shared";
import { api, type MusicResponse, type PlaybackState } from "../api.js";
import type { GuildOutletContext } from "./GuildLayout.js";
import {
  Badge,
  EmptyState,
  Field,
  PageHeader,
  SaveBar,
  Spinner,
  Switch,
  Toast,
} from "../components/ui.js";
import { useToast } from "../hooks/useToast.js";
import { formatDuration, timeAgo } from "../utils.js";

const TONES: Record<MusicStatus, "mint" | "amber" | "danger"> = {
  found: "mint",
  adapted: "amber",
  not_found: "danger",
};

const FILTERS: { value: MusicStatus | null; label: string }[] = [
  { value: null, label: "Tout" },
  ...MUSIC_STATUSES.map((status) => ({ value: status, label: MUSIC_STATUS_LABELS[status] })),
];

export default function Music() {
  const { guild } = useOutletContext<GuildOutletContext>();
  const [settings, setSettings] = useState<MusicSettings | null>(null);
  const [logs, setLogs] = useState<MusicLog[]>([]);
  const [counts, setCounts] = useState<Record<MusicStatus, number>>({
    found: 0,
    adapted: 0,
    not_found: 0,
  });
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const [filter, setFilter] = useState<MusicStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast, show } = useToast();

  const apply = useCallback((response: MusicResponse) => {
    setSettings(response.settings);
    setLogs(response.logs);
    setCounts(response.counts);
    setPlayback(response.playback);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .music(guild.id, filter)
      .then((response) => {
        if (cancelled) return;
        apply(response);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [guild.id, filter, apply]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      apply(await api.music(guild.id, filter));
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setRefreshing(false);
    }
  };

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const response = await api.updateMusic(guild.id, {
        enabled: settings.enabled,
        inactivitySeconds: settings.inactivitySeconds,
      });
      setSettings(response.settings);
      show("Réglages musique enregistrés 🎧");
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner label="Chargement..." />;
  if (error || !settings) {
    return (
      <EmptyState
        icon={<MusicIcon size={22} />}
        title="Impossible de charger la musique"
        text={error ?? "Réessaie plus tard je pense.."}
      />
    );
  }

  const total = counts.found + counts.adapted + counts.not_found;

  return (
    <div className="page">
      <PageHeader
        eyebrow="musique"
        title="Administration"
        subtitle="Les commandes /join, /play, /pause, /next et /previous, et le journal des recherches YouTube."
        actions={
          <button className="btn btn-secondary" onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
            Rafraîchir
          </button>
        }
      />

      <div className="split-grid split-even">
        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <Play size={13} /> lecteur
              </span>
              <h2>Actuellement</h2>
            </div>
            <Badge tone={playback?.connected ? "mint" : "neutral"}>
              {playback?.connected ? "connecté" : "hors vocal"}
            </Badge>
          </div>
          {playback?.connected ? (
            <div className="player-state">
              <span className={`player-icon ${playback.paused ? "is-paused" : ""}`}>
                {playback.paused ? <Pause size={20} /> : <Play size={20} />}
              </span>
              <div>
                <strong>{playback.playing ?? "File vide"}</strong>
                <span>
                  {playback.paused ? "En pause" : playback.playing ? "Lecture en cours" : "En attente"}
                  {playback.queued > 0 ? ` · ${playback.queued} en file` : ""}
                </span>
              </div>
            </div>
          ) : (
            <p className="muted-note">
              Lance <code>/join</code> ou <code>/play</code> dans un salon vocal : le bot se
              déconnecte tout seul après le délai d&apos;inactivité. (normallement)
            </p>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <MusicIcon size={13} /> réglages
              </span>
              <h2>Comportement</h2>
            </div>
            <Switch
              checked={settings.enabled}
              onChange={(value) => setSettings({ ...settings, enabled: value })}
              label="Activer la musique"
            />
          </div>
          <Field
            label="Déconnexion après inactivité"
            hint="secondes"
            help="180 s = 3 minutes sans musique jouée. Minimum 60 s."
          >
            <input
              className="input"
              type="number"
              min={60}
              max={3600}
              step={30}
              value={settings.inactivitySeconds}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  inactivitySeconds: Math.max(60, Math.min(3600, Number(event.target.value) || 180)),
                })
              }
            />
          </Field>
          <p className="muted-note">
            <Clock size={13} /> yt-dlp et ffmpeg doivent être disponibles sur la machine du bot!
            (<code>data/bin/yt-dlp.exe</code> pour windows, sinon prendre le binaire linux!).
          </p>
        </section>
      </div>

      <div className="stats-grid stats-grid-three">
        <div className="stat-card">
          <span className="stat-icon stat-mint">
            <Search size={19} />
          </span>
          <div>
            <span className="stat-label">Trouvées</span>
            <strong className="stat-value">{counts.found}</strong>
            <span className="stat-hint">nom exact</span>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon stat-amber">
            <ListMusic size={19} />
          </span>
          <div>
            <span className="stat-label">Adaptées</span>
            <strong className="stat-value">{counts.adapted}</strong>
            <span className="stat-hint">premier résultat</span>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon stat-rose">
            <Pause size={19} />
          </span>
          <div>
            <span className="stat-label">Non trouvées</span>
            <strong className="stat-value">{counts.not_found}</strong>
            <span className="stat-hint">sur {total} recherche{total > 1 ? "s" : ""}</span>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <span className="eyebrow">
              <ListMusic size={13} /> journal
            </span>
            <h2>Logs musiques</h2>
          </div>
          <div className="segmented segmented-4">
            {FILTERS.map((item) => (
              <button
                key={item.label}
                className={filter === item.value ? "is-active" : ""}
                onClick={() => setFilter(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {logs.length === 0 ? (
          <EmptyState
            icon={<MusicIcon size={20} />}
            title="Aucune recherche"
            text="La y'a un probleme TwT"
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Quand</th>
                  <th>Par</th>
                  <th>Recherche</th>
                  <th>Statut</th>
                  <th>Résultat</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td>{timeAgo(log.createdAt)}</td>
                    <td>{log.userName}</td>
                    <td>
                      <code>{log.query}</code>
                    </td>
                    <td>
                      <Badge tone={TONES[log.status]}>{MUSIC_STATUS_LABELS[log.status]}</Badge>
                    </td>
                    <td>
                      <div className="music-result">
                        {log.title ? (
                          log.url ? (
                            <a href={log.url} target="_blank" rel="noreferrer" className="text-link">
                              {log.title}
                            </a>
                          ) : (
                            <span>{log.title}</span>
                          )
                        ) : (
                          <span className="muted-note">—</span>
                        )}
                        <span className="music-result-meta">
                          {log.durationSeconds ? formatDuration(log.durationSeconds) : ""}
                          {log.durationSeconds && log.detail ? " · " : ""}
                          {log.detail ?? ""}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SaveBar saving={saving} onSave={() => void save()} hint="Les commandes suivent ce réglage a la prochaine musique" />
      <Toast toast={toast} />
    </div>
  );
}
