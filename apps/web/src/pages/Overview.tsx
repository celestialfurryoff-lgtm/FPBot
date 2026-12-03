import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Clock3,
  Crown,
  Gamepad2,
  Heart,
  Megaphone,
  RefreshCw,
  Send,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { GAME_META, type GuildOverview } from "@mochi/shared";
import { api } from "../api.js";
import type { GuildOutletContext } from "./GuildLayout.js";
import {
  Avatar,
  Badge,
  EmptyState,
  PageHeader,
  Spinner,
  StatCard,
  StatusDot,
} from "../components/ui.js";
import { formatNumber, formatUptime, timeAgo } from "../utils.js";

const EVENT_ICONS: Record<string, string> = {
  "bot.start": "🚀",
  "bot.error": "⚠️",
  welcome: "🐾",
  patpat: "💗",
  game: "🎮",
  announcement: "📣",
  event: "📅",
  guild: "🏠",
};

export default function Overview() {
  const { guild, me } = useOutletContext<GuildOutletContext>();
  const [data, setData] = useState<GuildOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.overview(guild.id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guild.id]);

  const online = data?.botStatus.ready ?? false;

  return (
    <div className="page">
      <PageHeader
        eyebrow="vue d'ensemble"
        title={`Bonjour, ${(me.user.globalName ?? me.user.username).split(" ")[0]}`}
        subtitle={`Voici comment se porte ${guild.name}, et ce qui s'y est passé récemment.`}
        actions={
          <button className="btn btn-secondary btn-small" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} /> Actualiser
          </button>
        }
      />

      {loading && !data ? <Spinner /> : null}
      {error ? (
        <EmptyState
          icon={<Activity size={22} />}
          title="Cant load server :("
          text={error}
          action={
            <button className="btn btn-secondary" onClick={() => void load()}>
              Retry
            </button>
          }
        />
      ) : null}

      {data ? (
        <>
          <section className={`overview-hero ${online ? "" : "is-offline"}`}>
            <div className="overview-hero-copy">
              <span className="eyebrow">
                <StatusDot online={online} />
                {online ? "API" : "Bot"} status
              </span>

              <h1>Dashboard</h1>

              <p>
                {online
                  ? `Dernière sync ${data.botStatus.updatedAt ? timeAgo(data.botStatus.updatedAt) : "à l'instant"}. Tout est prêt. `
                  : ":3"}
              </p>
              <div className="hero-actions">
                <Link to={`/g/${guild.id}/welcome`} className="btn btn-primary btn-small">
                  <Heart size={15} /> Régler l'accueil
                </Link>
                <Link to={`/g/${guild.id}/announcements`} className="btn btn-secondary btn-small">
                  <Megaphone size={15} /> Préparer une annonce
                </Link>
              </div>
            </div>
            <div className="overview-hero-art" aria-hidden="true">
              <img src="/mascot.png" alt="" />
            </div>
          </section>

          <section className="stats-grid">
            <StatCard
              icon={<Users size={19} />}
              label="Membres"
              value={formatNumber(data.stats.members)}
              hint="sur le serveur"
              tone="blue"
            />
            <StatCard
              icon={<Gamepad2 size={19} />}
              label="Parties jouées"
              value={formatNumber(data.stats.gamesPlayed)}
              hint={`${data.stats.activeGames} en cours`}
              tone="lav"
            />
            <StatCard
              icon={<Heart size={19} />}
              label="Patpats générés"
              value={formatNumber(data.stats.patpats)}
              hint="depuis le début"
              tone="rose"
            />
            <StatCard
              icon={<Send size={19} />}
              label="Annonces programmées"
              value={formatNumber(data.stats.scheduled)}
              hint={`${data.stats.templates} modèle${data.stats.templates > 1 ? "s" : ""}`}
              tone="mint"
            />
          </section>

          <div className="split-grid">
            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <Activity size={13} /> journal
                  </span>
                  <h2>Logs</h2>
                </div>
                <Badge tone="lav">{data.events.length} événements</Badge>
              </div>
              {data.events.length === 0 ? (
                <EmptyState
                  icon={<Sparkles size={20} />}
                  title="Pas de logs pour l'instant"
                  text="Probleme db?"
                />
              ) : (
                <ul className="timeline">
                  {data.events.map((event) => (
                    <li key={event.id} className={`timeline-item tone-${event.type}`}>
                      <span className="timeline-icon">{EVENT_ICONS[event.type] ?? "•"}</span>
                      <div>
                        <p>{event.message}</p>
                        <span>{timeAgo(event.createdAt)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <Trophy size={13} /> classement
                  </span>
                  <h2>Leaderboard</h2>
                </div>
                <Link to={`/g/${guild.id}/games`} className="text-link">
                  Tout voir <ArrowRight size={14} />
                </Link>
              </div>
              {data.leaderboard.length === 0 ? (
                <EmptyState
                  icon={<Crown size={20} />}
                  title="Pas de classement pour l'instant"
                  text="Probleme db?"
                  action={
                    <Link to={`/g/${guild.id}/games`} className="btn btn-secondary btn-small">
                      Voir les jeux activés <ArrowRight size={14} />
                    </Link>
                  }
                />
              ) : (
                <ol className="leaderboard">
                  {data.leaderboard.map((entry, index) => (
                    <li key={entry.userId}>
                      <span className={`rank rank-${index + 1}`}>{index + 1}</span>
                      <Avatar
                        name={entry.displayName ?? "Membre"}
                        size={34}
                        src={null}
                      />
                      <div className="leaderboard-name">
                        <strong>{entry.displayName ?? `Membre ${entry.userId.slice(-4)}`}</strong>
                        <span>
                          {entry.gamesWon} victoire{entry.gamesWon > 1 ? "s" : ""} ·{" "}
                          {entry.patpatsReceived} patpat{entry.patpatsReceived > 1 ? "s" : ""}
                        </span>
                      </div>
                      <span className="leaderboard-points">{entry.quizPoints} pts</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <div className="split-grid split-even">
            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <Clock3 size={13} /> dernières parties
                  </span>
                  <h2>Logs parties jouées</h2>
                </div>
              </div>
              {data.recentGames.length === 0 ? (
                <EmptyState
                  icon={<Gamepad2 size={20} />}
                  title="Aucune partie terminée"
                  text="Bug db?"
                />
              ) : (
                <ul className="result-list">
                  {data.recentGames.map((game) => {
                    const meta = GAME_META[game.gameKey];
                    const winners = game.players.filter((player) =>
                      game.winnerIds.includes(player.id),
                    );
                    return (
                      <li key={game.id}>
                        <span className="result-emoji">{meta.emoji}</span>
                        <div>
                          <strong>{meta.name}</strong>
                          <span>
                            {game.players.map((player) => player.name).join(" · ") || "—"}
                          </span>
                        </div>
                        <div className="result-end">
                          <Badge tone={winners.length > 0 ? "mint" : "neutral"}>
                            {winners.length > 0
                              ? `🏆 ${winners.map((player) => player.name).join(", ")}`
                              : game.outcome}
                          </Badge>
                          <span>{timeAgo(game.createdAt)}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="quick-grid">
              <Link to={`/g/${guild.id}/welcome`} className="quick-card quick-rose">
                <span>
                  <Heart size={20} />
                </span>
                <strong>Accueil</strong>
                <p>Message, salon et animation de patpat (gif).</p>
                <ArrowRight size={16} className="quick-arrow" />
              </Link>
              <Link to={`/g/${guild.id}/announcements`} className="quick-card quick-lav">
                <span>
                  <Megaphone size={20} />
                </span>
                <strong>Annonces</strong>
                <p>Embed et programmation.</p>
                <ArrowRight size={16} className="quick-arrow" />
              </Link>
              <Link to={`/g/${guild.id}/games`} className="quick-card quick-mint">
                <span>
                  <Gamepad2 size={20} />
                </span>
                <strong>Jeux</strong>
                <p>Activer les jeux et les parametrer</p>
                <ArrowRight size={16} className="quick-arrow" />
              </Link>
              <Link to={`/g/${guild.id}/settings`} className="quick-card quick-amber">
                <span>
                  <Sparkles size={20} />
                </span>
                <strong>Branding</strong>
                <p>Couleurs et textes du bot.</p>
                <ArrowRight size={16} className="quick-arrow" />
              </Link>
            </section>
          </div>

          <div className="status-strip">
            <span>
              <StatusDot online={online} /> {data.botStatus.tag ?? "Bot"}
            </span>
            <span>STATUT : Up depuis {formatUptime(data.botStatus.uptimeSeconds)}</span>
            <span>API : {Math.round(data.botStatus.ping)} ms</span>
            <span>SYNC : {data.botStatus.updatedAt ? `maj ${timeAgo(data.botStatus.updatedAt)}` : "jamais synchronisé, check les logs?"}</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
