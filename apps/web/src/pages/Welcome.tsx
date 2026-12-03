import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  Heart,
  Image as ImageIcon,
  RefreshCw,
  Send,
  Sparkles,
  Wand2,
} from "lucide-react";
import type { GuildConfig, PatpatStyle } from "@mochi/shared";
import { api, type GuildChannel } from "../api.js";
import type { GuildOutletContext } from "./GuildLayout.js";
import {
  Avatar,
  Badge,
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
import { formatPlaceholders } from "@mochi/shared";

export default function Welcome() {
  const { guild, me } = useOutletContext<GuildOutletContext>();
  const [config, setConfig] = useState<GuildConfig | null>(null);
  const [channels, setChannels] = useState<GuildChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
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

  const update = (patch: Partial<GuildConfig>) => {
    setConfig((current) => (current ? { ...current, ...patch } : current));
  };

  const save = async (): Promise<boolean> => {
    if (!config) return false;
    setSaving(true);
    try {
      const response = await api.updateConfig(guild.id, config);
      setConfig(response.config);
      show("Réglages d'accueil enregistrés 🐾");
      return true;
    } catch (err) {
      show((err as Error).message, "error");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    if (!config) return;
    if (!config.welcomeChannelId) {
      show("Choisis d'abord un salon de bienvenue.", "error");
      return;
    }
    setTesting(true);
    try {
      const saved = await save();
      if (!saved) return;
      await api.testWelcome(guild.id, null);
      show("Message de bienvenue envoyé en test (avec ton avatar) 🌿");
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setTesting(false);
    }
  };

  if (loading) return <Spinner label="On prépare le plaid…" />;
  if (error || !config) {
    return (
      <EmptyState
        icon={<Heart size={22} />}
        title="Impossible de charger l'accueil"
        text={error ?? "Réessaie dans un instant."}
      />
    );
  }

  const sampleText = formatPlaceholders(config.welcomeMessage, {
    user: `@${me.user.globalName ?? me.user.username}`,
    username: me.user.username,
    server: guild.name,
    count: guild.memberCount || 42,
  });

  const previewUrl = api.welcomePreviewUrl(
    guild.id,
    `${config.patpatStyle}-${config.patpatSpeed}-${config.patpatHearts ? 1 : 0}-${previewKey}`,
  );

  return (
    <div className="page">
      <PageHeader
        eyebrow="accueil & patpat"
        title=":3"
        subtitle="Chaque nouveau membre reçoit une animation générée avec sa photo de profil."
        actions={
          <button
            className="btn btn-secondary btn-small"
            onClick={() => void test()}
            disabled={testing || saving}
          >
            <Send size={15} /> {testing ? "Envoi…" : "Tester l'envoi"}
          </button>
        }
      />

      <div className="welcome-grid">
        <div className="welcome-forms">
          <section className="card">
            <div className="card-head">
              <div>
                <span className="eyebrow">
                  <Sparkles size={13} /> message d'arrivée
                </span>
                <h2>Animation GIF</h2>
              </div>
              <div className="switch-line">
                <span>{config.welcomeEnabled ? "Activé" : "En pause"}</span>
                <Switch
                  checked={config.welcomeEnabled}
                  onChange={(value) => update({ welcomeEnabled: value })}
                  label="Activer l'accueil"
                />
              </div>
            </div>

            <div className="form-grid">
              <Field label="Salon de bienvenue" help="Le bot doit pouvoir écrire dans ce salon.">
                <ChannelSelect
                  channels={channels}
                  value={config.welcomeChannelId}
                  onChange={(value) => update({ welcomeChannelId: value })}
                  noneLabel="Choisir un salon…"
                />
              </Field>

              <Field
                label="Texte de bienvenue"
                hint={`${config.welcomeMessage.length}/1900`}
                help="Variables disponibles : {user}, {username}, {server}, {count}."
              >
                <textarea
                  className="textarea"
                  rows={5}
                  value={config.welcomeMessage}
                  onChange={(event) => update({ welcomeMessage: event.target.value })}
                  maxLength={1900}
                />
                <div className="token-row">
                  {["{user}", "{username}", "{server}", "{count}"].map((token) => (
                    <button
                      key={token}
                      type="button"
                      className="token"
                      onClick={() =>
                        update({
                          welcomeMessage: `${config.welcomeMessage}${config.welcomeMessage.endsWith(" ") ? "" : " "}${token}`,
                        })
                      }
                    >
                      {token}
                    </button>
                  ))}
                </div>
              </Field>

              <div className="inline-field">
                <div>
                  <strong>Copie en message privé</strong>
                  <p>Envoie aussi le patpat en MP au nouveau membre (si ses MP sont ouverts).</p>
                </div>
                <Switch
                  checked={config.welcomeDm}
                  onChange={(value) => update({ welcomeDm: value })}
                  label="Accueil en MP"
                />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <span className="eyebrow">
                  <Wand2 size={13} /> animation
                </span>
                <h2>L'animation et sa vitesse</h2>
              </div>
              <Badge tone="rose">GIF personnalisé</Badge>
            </div>

            <div className="form-grid">
              <Field label="Qui fait le patpat ?" help="Une patte, ou la main classique du petpet.">
                <div className="segmented">
                  {(
                    [
                      { key: "paw", label: "Patte", emoji: "🐾" },
                      { key: "hand", label: "Main classique", emoji: "🖐️" },
                    ] as { key: PatpatStyle; label: string; emoji: string }[]
                  ).map((style) => (
                    <button
                      key={style.key}
                      type="button"
                      className={config.patpatStyle === style.key ? "is-active" : ""}
                      onClick={() => update({ patpatStyle: style.key })}
                    >
                      <span>{style.emoji}</span> {style.label}
                    </button>
                  ))}
                </div>
              </Field>

              <Field
                label="Vitesse de l'animation"
                hint={`${config.patpatSpeed} ms par image`}
                help="Plus la valeur est basse, plus le patpat est rapide."
              >
                <input
                  className="range"
                  type="range"
                  min={40}
                  max={160}
                  step={5}
                  value={config.patpatSpeed}
                  onChange={(event) => update({ patpatSpeed: Number(event.target.value) })}
                />
                <div className="range-labels">
                  <span>Vif</span>
                  <span>Tout doux</span>
                </div>
              </Field>

              <div className="inline-field">
                <div>
                  <strong>Petits cœurs</strong>
                  <p>Ajoute des cœurs et des étincelles autour de l'avatar.</p>
                </div>
                <Switch
                  checked={config.patpatHearts}
                  onChange={(value) => update({ patpatHearts: value })}
                  label="Cœurs"
                />
              </div>

              <Field
                label="Anti-spam des /patpat"
                hint={`${config.patpatCooldownSeconds} s`}
                help="Un petit délai entre deux patpats du même membre, pour éviter le spam."
              >
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={120}
                  value={config.patpatCooldownSeconds}
                  onChange={(event) =>
                    update({ patpatCooldownSeconds: Number(event.target.value) })
                  }
                />
              </Field>
            </div>
          </section>
        </div>

        <aside className="preview-column">
          <div className="preview-card">
            <div className="preview-head">
              <div>
                <span className="eyebrow">
                  <ImageIcon size={13} /> aperçu réel
                </span>
                <h3>Comme dans Discord</h3>
              </div>
              <button
                className="icon-btn"
                onClick={() => setPreviewKey((value) => value + 1)}
                title="Régénérer l'aperçu"
              >
                <RefreshCw size={16} />
              </button>
            </div>

            <div className="welcome-preview">
              <div className="preview-message-head">
                <Avatar src="/mascot.png" name="Mochi" size={34} />
                <strong>Mochi</strong>
                <Badge tone="lav">APP</Badge>
                <span>aujourd&apos;hui</span>
              </div>
              <p className="preview-text">{sampleText}</p>
              <div className="preview-gif-frame">
                <img src={previewUrl} alt="Aperçu animé du patpat" />
              </div>
              <div className="preview-channel">
                <span>#</span> bienvenue
              </div>
            </div>

            <p className="preview-help">
              Cette animation est générée à la volée avec <strong>ta</strong> photo de profil.
              Chaque membre reçoit la sienne, dans le style choisi.
            </p>

            <div className="preview-actions">
              <button
                className="btn btn-secondary btn-small"
                onClick={() => void test()}
                disabled={testing}
              >
                <Send size={15} /> {testing ? "Envoi…" : "Envoyer un test"}
              </button>
              <button
                className="btn btn-ghost btn-small"
                onClick={() => setPreviewKey((value) => value + 1)}
              >
                <RefreshCw size={15} /> Rejouer
              </button>
            </div>
          </div>

          {channels.length === 0 ? (
            <div className="hint-card">
              <strong>Salons non synchronisés</strong>
              <p>
                Redémarre le bot ou attends quelques secondes : il synchronise automatiquement les
                salons du serveur.
              </p>
            </div>
          ) : null}
        </aside>
      </div>

      <SaveBar
        saving={saving}
        onSave={() => void save()}
        hint="Le message, le salon et l'animation sont enregistrés en base, par serveur."
      />
      <Toast toast={toast} />
    </div>
  );
}
