import { useSearchParams } from "react-router-dom";
import { LogIn, PawPrint } from "lucide-react";
import { Logo } from "../components/Logo.js";
import { apiUrl } from "../api.js";

export default function Login({ error }: { error?: string | null }) {
  const [params] = useSearchParams();
  const authError = params.get("auth") === "error";
  const message =
    error ??
    (authError
      ? "Config OAuth invalide."
      : null);

  return (
    <div className="login-page">
      <div className="login-card">
        <Logo size={64} />
        <span className="eyebrow">
          <PawPrint size={13} /> Dashboard V1.3
        </span>
        <h1>Dashboard</h1>
        <p>
          Connection via discord pour l'administration du bot.
        </p>
        {message ? <div className="auth-error">{message}</div> : null}
        <a className="btn btn-primary btn-large" href={apiUrl("/auth/discord")}>
          <LogIn size={18} /> Se connecter avec Discord
        </a>
        <small>(Réservé aux administrateurs.)</small>
      </div>
    </div>
  );
}
