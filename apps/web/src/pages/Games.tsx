import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Gamepad2, Sparkles, Timer, Trophy, Users } from "lucide-react";
import {
  GAME_META,
  GAME_ORDER,
  defaultGameSettings,
  type GameKey,
  type GuildGameSettings,
} from "@mochi/shared";
import {
  api,
  type GameSettingsResponse,
  type GameStatsResponse,
} from "../api.js";
import type { GuildOutletContext } from "./GuildLayout.js";
import {
  Avatar,
  Badge,
  EmptyState,
  PageHeader,
  SaveBar,
  Spinner,
  Switch,
  Toast,
} from "../components/ui.js";
import { useToast } from "../hooks/useToast.js";
import { formatDuration, timeAgo } from "../utils.js";

interface OptionControl {
  key: string;
  label: string;
  min: number;
  max: number;
  suffix?: string;
}

const OPTIONS: Partial<Record<GameKey, OptionControl>> = {
  quiz: { key: "questions", label: "Questions par quiz", min: 3, max: 10 },
  petitbac: { key: "rounds", label: "Manches", min: 1, max: 5 },
  wordle: { key: "attempts", label: "Essais", min: 4, max: 8 },
  mastermind: { key: "attempts", label: "Essais", min: 6, max: 12 },
  memory: { key: "pairs", label: "Paires", min: 4, max: 8 },
};

export default function Games() {
  const { guild } = useOutletContext<GuildOutletContext>();
  const [settings, setSettings] = useState<GuildGameSettings | null>(null);
  const [stats, setStats] = useState<GameStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast, show } = useToast();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([api.games(guild.id), api.gameStats(guild.id)])
      .then(([gamesResponse, statsResponse]: [GameSettingsResponse, GameStatsResponse]) => {
        if (cancelled) return;
        setSettings({ ...defaultGameSettings(), ...gamesResponse.settings });
        setStats(statsResponse);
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
  }, [guild.id]);

  const update = (key: GameKey, changes: Partial<GuildGameSettings[GameKey]>) => {
    setSettings((current) =>
      current
        ? {
            ...current,
            [key]: {
              ...current[key],
              ...changes,
              options: { ...current[key].options, ...(changes.options ?? {}) },
            },
          }
        : current,
    );
  };

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const response = await api.updateGames(
        guild.id,
        GAME_ORDER.map((key) => ({
          key,
          enabled: settings[key].enabled,
          turnSeconds: settings[key].turnSeconds,
          options: settings[key].options,
        })),
      );
      setSettings(response.settings as GuildGameSettings);
      show("Réglages des jeux enregistrés 🎮");
      setStats(await api.gameStats(guild.id));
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
        icon={<Gamepad2 size={22} />}
        title="Impossible de charger les jeux"
        text={error ?? "Check les logs?"}
      />
    );
  }

  const maxCount = Math.max(1, ...(stats?.counts.map((count) => count.count) ?? [1]));
  const enabledCount = GAME_ORDER.filter((key) => settings[key].enabled).length;

  return (
    <div className="page">
      <PageHeader
        eyebrow="jeux & scores"
        title="Liste des jeux"
        subtitle={`${enabledCount} jeux sur ${GAME_ORDER.length} sont autorisés aux membres. (1 partie max par salon)`}
        actions={
          <span className="soft-pill">
            <Sparkles size={14} /> Sauvegarde serveur
          </span>
        }
      />

      <div className="game-grid">
        {GAME_ORDER.map((key) => {
          const meta = GAME_META[key];
          const setting = settings[key];
          const option = OPTIONS[key];
          return (
            <article className={`game-card ${setting.enabled ? "" : "is-off"}`} key={key}>
              <div className="game-card-head">
                <span className="game-emoji">{meta.emoji}</span>
                <div className="game-title">
                  <strong>{meta.name}</strong>
                  <span>{meta.players}</span>
                </div>
                <Switch
                  checked={setting.enabled}
                  onChange={(value) => update(key, { enabled: value })}
                  label={`Activer ${meta.name}`}
                />
              </div>
              <p className="game-desc">{meta.description}</p>
              <div className="game-controls">
                <label className="mini-field">
                  <span>
                    <Timer size={13} /> Chrono par tour
                  </span>
                  <div className="mini-input">
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={3600}
                      step={10}
                      value={setting.turnSeconds}
                      onChange={(event) =>
                        update(key, { turnSeconds: Math.max(0, Number(event.target.value)) })
                      }
                    />
                    <small>sec - 0 = aucun</small>
                  </div>
                </label>
                {option ? (
                  <label className="mini-field">
                    <span>{option.label}</span>
                    <div className="mini-input">
                      <input
                        className="input"
                        type="number"
                        min={option.min}
                        max={option.max}
                        value={Number(setting.options[option.key] ?? option.min)}
                        onChange={(event) =>
                          update(key, {
                            options: {
                              [option.key]: Math.min(
                                option.max,
                                Math.max(option.min, Number(event.target.value)),
                              ),
                            },
                          })
                        }
                      />
                      <small>{option.suffix ?? `${option.min}–${option.max}`}</small>
                    </div>
                  </label>
                ) : null}
              </div>
              <div className="game-foot">
                <Badge tone={setting.enabled ? "mint" : "neutral"}>
                  {setting.enabled ? "Ouvert" : "Pause"}
                </Badge>
                <code>/{meta.command}</code>
              </div>
            </article>
          );
        })}
      </div>

      <SaveBar
        saving={saving}
        onSave={() => void save()}
        hint="Les settings s'appliquerons aux prochaines parties"
      />

      {stats ? (
        <>
          <div className="stats-grid stats-grid-three">
            <div className="stat-card">
              <span className="stat-icon stat-lav">
                <Gamepad2 size={19} />
              </span>
              <div>
                <span className="stat-label">Parties terminées</span>
                <strong className="stat-value">{stats.total}</strong>
                <span className="stat-hint">(tout jeux)</span>
              </div>
            </div>
            <div className="stat-card">
              <span className="stat-icon stat-rose">
                <Users size={19} />
              </span>
              <div>
                <span className="stat-label">Joueurs classés</span>
                <strong className="stat-value">{stats.leaderboard.length}</strong>
                <span className="stat-hint">avec au moins une partie jouée</span>
              </div>
            </div>
            <div className="stat-card">
              <span className="stat-icon stat-mint">
                <Trophy size={19} />
              </span>
              <div>
                <span className="stat-label">Victoires</span>
                <strong className="stat-value">
                  {stats.leaderboard.reduce((total, entry) => total + entry.gamesWon, 0)}
                </strong>
                <span className="stat-hint">:3</span>
              </div>
            </div>
          </div>

          <div className="split-grid split-even">
            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <Trophy size={13} /> classement
                  </span>
                  <h2>Les meilleures joueurs</h2>
                </div>
              </div>
              {stats.leaderboard.length === 0 ? (
                <EmptyState
                  icon={<Trophy size={20} />}
                  title="Classement vide"
                  text="Les parties terminées remplirons ce tableau automatiquement. (ou bug si rien n'apparait apres plusieurs parties)"
                />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Joueur</th>
                        <th>Parties</th>
                        <th>Victoires</th>
                        <th>Patpats</th>
                        <th>Points quiz</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.leaderboard.map((entry, index) => (
                        <tr key={entry.userId}>
                          <td>
                            <span className={`rank rank-${index + 1}`}>{index + 1}</span>
                          </td>
                          <td>
                            <div className="table-player">
                              <Avatar name={entry.displayName ?? "Membre"} size={28} />
                              <span>{entry.displayName ?? `Membre ${entry.userId.slice(-4)}`}</span>
                            </div>
                          </td>
                          <td>{entry.gamesPlayed}</td>
                          <td>{entry.gamesWon}</td>
                          <td>{entry.patpatsReceived}</td>
                          <td>{entry.quizPoints}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <Gamepad2 size={13} /> répartition
                  </span>
                  <h2>Jeux les plus joués</h2>
                </div>
              </div>
              <ul className="bar-list">
                {stats.counts
                  .slice()
                  .sort((a, b) => b.count - a.count)
                  .map((count) => {
                    const meta = GAME_META[count.key];
                    return (
                      <li key={count.key}>
                        <span className="bar-label">
                          {meta.emoji} {meta.name}
                        </span>
                        <div className="bar-track">
                          <span
                            className="bar-fill"
                            style={{ width: `${Math.max(3, (count.count / maxCount) * 100)}%` }}
                          />
                        </div>
                        <span className="bar-value">{count.count}</span>
                      </li>
                    );
                  })}
              </ul>
            </section>
          </div>

          <section className="card">
            <div className="card-head">
              <div>
                <span className="eyebrow">
                  <Trophy size={13} /> meilleurs joueurs
                </span>
                <h2>Les meilleurs de chaque jeu</h2>
              </div>
            </div>
            {stats.palmares.length === 0 ? (
              <p className="muted-note">
                Check les logs la c'est pas normal fro
              </p>
            ) : (
              <div className="palmares-grid">
                {stats.palmares.map((board) => {
                  const meta = GAME_META[board.gameKey];
                  return (
                    <div className="palmares-card" key={board.gameKey}>
                      <div className="palmares-head">
                        <span className="game-emoji">{meta.emoji}</span>
                        <div>
                          <strong>{meta.name}</strong>
                          <span>
                            {board.total} partie{board.total > 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>
                      <ol className="palmares-list">
                        {board.players.map((player, index) => (
                          <li key={player.userId}>
                            <span className={`rank rank-${index + 1}`}>{index + 1}</span>
                            <span>{player.displayName}</span>
                            <strong>
                              {player.wins}🏆 / {player.played}
                            </strong>
                          </li>
                        ))}
                      </ol>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <span className="eyebrow">dernières parties</span>
                <h2>Logs des parties</h2>
              </div>
            </div>
            {stats.recentGames.length === 0 ? (
              <p className="muted-note">Aucune partie trouvé.. c po normal</p>
            ) : (
              <ul className="result-list">
                {stats.recentGames.map((game) => {
                  const meta = GAME_META[game.gameKey];
                  const winners = game.players.filter((player) =>
                    game.winnerIds.includes(player.id),
                  );
                  return (
                    <li key={game.id}>
                      <span className="result-emoji">{meta.emoji}</span>
                      <div>
                        <strong>{meta.name}</strong>
                        <span>{game.players.map((player) => player.name).join(" · ") || "—"}</span>
                      </div>
                      <div className="result-end">
                        <Badge tone={winners.length ? "mint" : "neutral"}>
                          {winners.length ? `🏆 ${winners.map((p) => p.name).join(", ")}` : game.outcome}
                        </Badge>
                        <span>
                          {timeAgo(game.createdAt)} · {formatDuration(game.durationSeconds)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      ) : null}

      <Toast toast={toast} />
    </div>
  );
}
