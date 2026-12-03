import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { ApiError, api, type MeResponse } from "./api.js";
import { Logo } from "./components/Logo.js";
import Login from "./pages/Login.js";
import GuildLayout from "./pages/GuildLayout.js";
import Overview from "./pages/Overview.js";
import Welcome from "./pages/Welcome.js";
import Announcements from "./pages/Announcements.js";
import Games from "./pages/Games.js";
import Settings from "./pages/Settings.js";
import Presence from "./pages/Presence.js";
import Ops from "./pages/Ops.js";
import Music from "./pages/Music.js";

function Splash() {
  return (
    <div className="splash">
      <div className="splash-logo">
        <Logo size={72} />
      </div>
      <Loader2 size={22} className="spin" />
      <span>On réveille les pattes…</span>
    </div>
  );
}

function Home({ me, error }: { me: MeResponse | null; error: string | null }) {
  if (!me) return <Login error={error} />;
  return <Navigate to={`/g/${me.guild.id}/overview`} replace />;
}

export default function App() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.me();
      setMe(data);
      setError(null);
    } catch (err) {
      setMe(null);
      setError(err instanceof ApiError && err.status !== 401 ? err.message : null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setMe(null);
      setError(null);
      navigate("/");
    }
  }, [navigate]);

  if (loading) return <Splash />;

  return (
    <Routes>
      <Route path="/" element={<Home me={me} error={error} />} />
      <Route
        path="/g/:guildId"
        element={me ? <GuildLayout me={me} onLogout={logout} /> : <Navigate to="/" replace />}
      >
        <Route index element={<Navigate to="overview" replace />} />
        <Route path="overview" element={<Overview />} />
        <Route path="welcome" element={<Welcome />} />
        <Route path="announcements" element={<Announcements />} />
        <Route path="games" element={<Games />} />
        <Route path="presence" element={<Presence />} />
        <Route path="music" element={<Music />} />
        <Route path="ops" element={<Ops />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="overview" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
