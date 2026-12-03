import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  CalendarDays,
  MessageCircleHeart,
  Palette,
  PawPrint,
  Settings2,
  Sparkles,
} from "lucide-react";
import type { GuildConfig } from "@mochi/shared";
import { api, type GuildChannel } from "../api.js";
import type { GuildOutletContext } from "./GuildLayout.js";
import {
  ChannelSelect,
  EmptyState,
  Field,
  PageHeader,
  SaveBar,
  Spinner,
  Switch,
  Toast,
} from "../components/ui.js";
import { useToast } from "../hooks/useToast.js";

export default function Settings() {
  const { guild, me } = useOutletContext<GuildOutletContext>();
  const [config, setConfig] = useState<GuildConfig | null>(null);
  const [channels, setChannels] = useState<GuildChannel[]>([]);
  const [responses, setResponses] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast, show } = useToast();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([api.config(guild.id), api.channels(guild.id)])
      .then(([configResponse, channelResponse]) => {
        if (cancelled) return;
        setConfig(configResponse.config);
        setChannels(channelResponse.channels);
        setResponses(configResponse.config.patpatResponses.join("\n"));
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

  const update = (changes: Partial<GuildConfig>) =>
    setConfig((current) => (current ? { ...current, ...changes } : current));

  const save = async () => {
    if (!config) return;
    const lines = responses
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 12);
    if (lines.length === 0) {
      show("Garde au moins une variante de patpat 🐾", "error");
      return;
    }
    setSaving(true);
    try {
      const response = await api.updateConfig(guild.id, {
        ...config,
        patpatResponses: lines,
      });
      setConfig(response.config);
      setResponses(response.config.patpatResponses.join("\n"));
      show("Réglages enregistrés 🌿");
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner label="On cherche les réglages…" />;
  if (error || !config) {
    return (
      <EmptyState
        icon={<Settings2 size={22} />}
        title="Impossible de charger les réglages"
        text={error ?? "Réessaie dans un instant."}
      />
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="réglages"
        title="Les petites manies de Mochi"
        subtitle="Identité, textes, événements et salons : tout ce qui donne sa personnalité au bot."
      />

      <div className="settings-grid">
        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <Palette size={13} /> Branding
              </span>
              <h2>Couleurs et textes</h2>
            </div>
          </div>
          <div className="form-grid">
            <Field
              label="Surnom du bot sur ce serveur"
              hint="Vide = nom global"
              help="Discord applique ce surnom au bot. La permission 'Gérer les pseudos' est obligatoire."
            >
              <input
                className="input"
                value={config.botNickname ?? ""}
                maxLength={32}
                placeholder="Mochi"
                onChange={(event) => update({ botNickname: event.target.value || null })}
              />
            </Field>
            <div className="form-row">
              <Field label="Couleurs" help="Utilisée par les embeds du bot par exemple.">
                <div className="color-field">
                  <input
                    type="color"
                    value={config.embedColor}
                    onChange={(event) => update({ embedColor: event.target.value })}
                    aria-label="Couleur d'accent"
                  />
                  <input
                    className="input"
                    value={config.embedColor}
                    maxLength={7}
                    onChange={(event) => update({ embedColor: event.target.value })}
                  />
                </div>
              </Field>
              <Field label="Signature des embeds" hint="Optionnel">
                <input
                  className="input"
                  value={config.footerText ?? ""}
                  maxLength={200}
                  placeholder="Ex : le meilleur serveur t'a la vision"
                  onChange={(event) => update({ footerText: event.target.value || null })}
                />
              </Field>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <MessageCircleHeart size={13} /> textes de patpat
              </span>
              <h2>Phrases de patpat</h2>
            </div>
          </div>
          <Field
            label="Variantes de /patpat"
            hint="Une par ligne - 12 max (sinon c'est chiant)"
            help="Utilise {author} et {target}. Le bot en choisit une au hasard pour pas etre répétitif."
          >
            <textarea
              className="textarea"
              rows={7}
              value={responses}
              onChange={(event) => setResponses(event.target.value)}
            />
          </Field>
          <div className="phrase-preview">
            {responses
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean)
              .slice(0, 3)
              .map((line, index) => (
                <span key={index}>
                  {line
                    .replaceAll("{author}", me.user.globalName ?? me.user.username)
                    .replaceAll("{target}", guild.name)}
                </span>
              ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <CalendarDays size={13} /> événements Discord
              </span>
              <h2>Annoncer les rdv</h2>
            </div>
            <div className="switch-line">
              <span>{config.eventsEnabled ? "Activé" : "En pause"}</span>
              <Switch
                checked={config.eventsEnabled}
                onChange={(value) => update({ eventsEnabled: value })}
                label="Annonces d'événements"
              />
            </div>
          </div>
          <div className="form-grid">
            <Field
              label="Salon des événements"
              help="Si vide, le salon des annonces est utilisé. Le bot poste à la création, la modification et le lancement (normalement)."
            >
              <ChannelSelect
                channels={channels}
                value={config.eventChannelId}
                onChange={(value) => update({ eventChannelId: value })}
                noneLabel="Utiliser le salon d'annonces"
              />
            </Field>
            <Field label="Salon des annonces" help="Sert aussi de valeur par défaut dans l'éditeur d'annonces.">
              <ChannelSelect
                channels={channels}
                value={config.announcementsChannelId}
                onChange={(value) => update({ announcementsChannelId: value })}
                noneLabel="Aucun salon"
              />
            </Field>
            <Field
              label="Phrase d'annonce d'événement"
              help="Variables : {event}, {date}, {link}, {server}."
            >
              <textarea
                className="textarea"
                rows={3}
                value={config.eventMessage}
                maxLength={1900}
                onChange={(event) => update({ eventMessage: event.target.value })}
              />
            </Field>
          </div>
        </section>

        <aside className="card identity-card">
          <span className="eyebrow">
            <PawPrint size={13} /> Branding actuel
          </span>
          <img src="/mascot.png" alt="Mascotte temporaire" />
          <h2>"Mochi" (pour le moment)</h2>
          <p>
            Le nom, le logo et la mascotte sont des placeholders! Tout est centralisé pour
            être remplacé facilement : <code>BOT_NAME</code> dans le <code>.env</code>, le logo dans{" "}
            <code>components/Logo.tsx</code> et les couleurs CSS dans <code>styles.css</code>.
          </p>
          <div className="identity-palette">
            <span style={{ background: "#e98ba6" }} />
            <span style={{ background: "#f7c9b4" }} />
            <span style={{ background: "#b9a6e0" }} />
            <span style={{ background: "#9ccfb4" }} />
            <span style={{ background: "#fdf7f2" }} />
          </div>
          <p className="identity-note">
            <Sparkles size={14} /> Le bot Discord peut être renommé dans le portail développeur sans
            toucher au code (si mochi ca te va pas bah tant pis).
          </p>
        </aside>
      </div>

      <SaveBar saving={saving} onSave={() => void save()} />
      <Toast toast={toast} />
    </div>
  );
}
