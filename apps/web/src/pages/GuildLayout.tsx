import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useParams } from "react-router-dom";
import {
  Activity,
  ChevronRight,
  Gamepad2,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Music,
  PawPrint,
  ServerCog,
  Settings2,
  X,
} from "lucide-react";
import type { GuildSummary } from "@mochi/shared";
import type { MeResponse } from "../api.js";
import { Avatar, StatusDot } from "../components/ui.js";
import { Logo } from "../components/Logo.js";
import { formatUptime } from "../utils.js";

export interface GuildOutletContext {
  me: MeResponse;
  guild: GuildSummary;
}

const NAV = [
  { to: "overview", label: "Vue d'ensemble", icon: LayoutDashboard },
  { to: "welcome", label: "Bienvenue & patpat", icon: HeartHandshake },
  { to: "announcements", label: "Annonces", icon: Megaphone },
  { to: "games", label: "Jeux & scores", icon: Gamepad2 },
  { to: "presence", label: "Présence & planning", icon: Activity },
  { to: "music", label: "Musique", icon: Music },
  { to: "ops", label: "Ops & sauvegardes", icon: ServerCog },
  { to: "settings", label: "Réglages", icon: Settings2 },
];

export default function GuildLayout({
  me,
  onLogout,
}: {
  me: MeResponse;
  onLogout: () => Promise<void>;
}) {
  const { guildId } = useParams();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const guild = me.guild;

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  if (guildId !== guild.id) {
    return <Navigate to={`/g/${guild.id}/overview`} replace />;
  }

  const online = me.botStatus.ready;

  return (
    <div className="app-shell">
      <button
        className={`mobile-backdrop ${menuOpen ? "is-open" : ""}`}
        onClick={() => setMenuOpen(false)}
        aria-label="Fermer le menu"
      />
      <aside className={`sidebar ${menuOpen ? "is-open" : ""}`}>
        <div className="sidebar-top">
          <Link to="/" className="brand">
            <Logo size={40} />
            <span className="brand-text">
              <strong>Mochi</strong>
              <small>Bot officiel de Fur & Paw</small>
            </span>
          </Link>
          <button
            className="icon-btn sidebar-close"
            onClick={() => setMenuOpen(false)}
            aria-label="Fermer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="guild-switcher">
          <Avatar src={guild.iconUrl} name={guild.name} size={38} />
          <span>
            <small>Serveur</small>
            <strong>{guild.name}</strong>
          </span>
        </div>

        <nav className="sidebar-nav" aria-label="Navigation du serveur">
          <span className="nav-label">Gérer</span>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={`/g/${guild.id}/${item.to}`}
              className={({ isActive }) => `nav-item ${isActive ? "is-active" : ""}`}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-note">
          <span className="sidebar-note-icon">
            <PawPrint size={18} />
          </span>
          <p>
            <strong>:3</strong>
            Tout est réglé ici.
          </p>
        </div>

        <div className="sidebar-bottom">
          <div className="user-card">
            <Avatar src={me.user.avatarUrl} name={me.user.globalName ?? me.user.username} size={36} />
            <div className="user-card-text">
              <strong>{me.user.globalName ?? me.user.username}</strong>
              <span>@{me.user.username}</span>
            </div>
            <button className="icon-btn" onClick={() => void onLogout()} title="Se déconnecter">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button className="icon-btn mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Ouvrir le menu">
            <Menu size={20} />
          </button>
          <div className="topbar-crumb">
            <span>Dashboard</span>
            <ChevronRight size={14} />
            <strong>{guild.name}</strong>
          </div>
          <div className="topbar-actions">
            <span className={`bot-state ${online ? "is-online" : "is-offline"}`}>
              <StatusDot online={online} />
              {online ? `en ligne · ${Math.round(me.botStatus.ping)} ms` : "bot hors ligne"}
            </span>
            <span className="topbar-uptime">{formatUptime(me.botStatus.uptimeSeconds)}</span>
          </div>
        </header>
        <main className="content">
          <Outlet context={{ me, guild } satisfies GuildOutletContext} />
        </main>
      </div>
    </div>
  );
}
