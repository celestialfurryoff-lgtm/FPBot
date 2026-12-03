import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import {
  CalendarClock,
  Image as ImageIcon,
  Layers,
  Megaphone,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  ANNOUNCEMENT_LIMITS,
  emptyAnnouncement,
  type AnnouncementPayload,
  type AnnouncementTemplate,
  type ScheduledAnnouncement,
} from "@mochi/shared";
import { api, type GuildChannel } from "../api.js";
import type { GuildOutletContext } from "./GuildLayout.js";
import {
  Badge,
  ChannelSelect,
  EmptyState,
  Field,
  PageHeader,
  Spinner,
  Switch,
  Toast,
} from "../components/ui.js";
import { DiscordPreview } from "../components/DiscordPreview.js";
import { useToast } from "../hooks/useToast.js";
import { formatDateTime, localInputToIso, timeAgo } from "../utils.js";

const STATUS_LABELS: Record<string, { label: string; tone: "mint" | "amber" | "danger" | "neutral" }> = {
  pending: { label: "Programmée", tone: "amber" },
  sent: { label: "Envoyée", tone: "mint" },
  failed: { label: "Échec", tone: "danger" },
  canceled: { label: "Annulée", tone: "neutral" },
};

export default function Announcements() {
  const { guild } = useOutletContext<GuildOutletContext>();
  const [templates, setTemplates] = useState<AnnouncementTemplate[]>([]);
  const [queue, setQueue] = useState<ScheduledAnnouncement[]>([]);
  const [channels, setChannels] = useState<GuildChannel[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("Nouvelle annonce");
  const [payload, setPayload] = useState<AnnouncementPayload>(emptyAnnouncement);
  const [channelId, setChannelId] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [tab, setTab] = useState<"templates" | "queue">("templates");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState<"test" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast, show } = useToast();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.templates(guild.id),
      api.queue(guild.id),
      api.channels(guild.id),
      api.config(guild.id),
    ])
      .then(([templateResponse, queueResponse, channelResponse, configResponse]) => {
        if (cancelled) return;
        setTemplates(templateResponse.templates);
        setQueue(queueResponse.queue);
        setChannels(channelResponse.channels);
        setChannelId(
          configResponse.config.announcementsChannelId ?? channelResponse.channels[0]?.id ?? "",
        );
        if (templateResponse.templates[0]) {
          applyTemplate(templateResponse.templates[0]);
        }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guild.id]);

  function applyTemplate(template: AnnouncementTemplate) {
    setSelectedId(template.id);
    setName(template.name);
    setPayload({ ...emptyAnnouncement(), ...template.payload });
  }

  function startNew() {
    setSelectedId(null);
    setName("Nouvelle annonce");
    setPayload(emptyAnnouncement());
    setSendAt("");
    setTab("templates");
  }

  const patch = (changes: Partial<AnnouncementPayload>) =>
    setPayload((current) => ({ ...current, ...changes }));

  const save = async () => {
    if (!name.trim()) {
      show("Donne un nom au modèle 🐾", "error");
      return;
    }
    setSaving(true);
    try {
      const response = selectedId
        ? await api.updateTemplate(guild.id, selectedId, name.trim(), payload)
        : await api.createTemplate(guild.id, name.trim(), payload);
      const template = response.template;
      setTemplates((current) => {
        const others = current.filter((item) => item.id !== template.id);
        return [template, ...others];
      });
      setSelectedId(template.id);
      setName(template.name);
      show(selectedId ? "Modèle mis à jour 🌿" : "Modèle enregistré 🐾");
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!selectedId) return;
    if (!window.confirm("Supprimer ce modèle d'annonce ?")) return;
    try {
      await api.deleteTemplate(guild.id, selectedId);
      setTemplates((current) => current.filter((item) => item.id !== selectedId));
      startNew();
      show("Modèle supprimé.");
    } catch (err) {
      show((err as Error).message, "error");
    }
  };

  const dispatch = async (mode: "test" | "publish") => {
    if (!channelId) {
      show("Choisis un salon avant d'envoyer.", "error");
      return;
    }
    setSending(mode);
    try {
      const iso = mode === "publish" ? localInputToIso(sendAt) : undefined;
      const result = await api.sendAnnouncement(guild.id, {
        channelId,
        payload,
        test: mode === "test",
        ...(iso ? { sendAt: iso } : {}),
      });
      if (result.scheduled) {
        show(`Annonce programmée pour ${sendAt ? formatDateTime(sendAt) : "plus tard"} 🐾`);
        setTab("queue");
      } else {
        show(mode === "test" ? "Annonce de test envoyée dans le salon 🌿" : "Annonce publiée 📣");
      }
      setQueue((await api.queue(guild.id)).queue);
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setSending(null);
    }
  };

  const cancelScheduled = async (id: string) => {
    try {
      await api.cancelAnnouncement(guild.id, id);
      setQueue((await api.queue(guild.id)).queue);
      show("Annonce annulée.");
    } catch (err) {
      show((err as Error).message, "error");
    }
  };

  if (loading) return <Spinner label="On dépoussière les modèles…" />;
  if (error) {
    return (
      <EmptyState
        icon={<Megaphone size={22} />}
        title="Impossible de charger les annonces"
        text={error}
      />
    );
  }

  const pending = queue.filter((item) => item.status === "pending").length;

  return (
    <div className="page">
      <PageHeader
        eyebrow="annonces & événements"
        title="Annonces"
        subtitle="Création des embeds et programmation des envois sur Discord."
        actions={
          <button className="btn btn-secondary btn-small" onClick={startNew}>
            <Plus size={15} /> Nouveau modèle
          </button>
        }
      />

      <div className="tabs">
        <button className={tab === "templates" ? "is-active" : ""} onClick={() => setTab("templates")}>
          <Layers size={15} /> Modèles <span>{templates.length}</span>
        </button>
        <button className={tab === "queue" ? "is-active" : ""} onClick={() => setTab("queue")}>
          <CalendarClock size={15} /> File d'envoi <span>{pending}</span>
        </button>
      </div>

      {tab === "templates" ? (
        <div className="announcement-layout">
          <aside className="template-sidebar card">
            <div className="card-head compact">
              <div>
                <span className="eyebrow">
                  <Layers size={13} /> bibliothèque
                </span>
                <h2>Modèles</h2>
              </div>
            </div>
            {templates.length === 0 ? (
              <p className="muted-note">Aucun modèle pour l'instant.</p>
            ) : (
              <ul className="template-list">
                {templates.map((template) => (
                  <li key={template.id}>
                    <button
                      className={selectedId === template.id ? "is-active" : ""}
                      onClick={() => applyTemplate(template)}
                    >
                      <strong>{template.name}</strong>
                      <span>
                        {template.payload.title || "Sans titre"} · {timeAgo(template.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button className="btn btn-secondary btn-small template-new" onClick={startNew}>
              <Plus size={14} /> Nouveau modèle
            </button>
          </aside>

          <div className="announcement-editor">
            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <Sparkles size={13} /> contenu
                  </span>
                  <h2>{selectedId ? "Modifier le modèle" : "Créer une annonce"}</h2>
                </div>
                {selectedId ? (
                  <button className="btn btn-danger btn-small" onClick={() => void remove()}>
                    <Trash2 size={14} /> Supprimer
                  </button>
                ) : null}
              </div>
              <div className="form-grid">
                <Field label="Nom du modèle" hint="Sert uniquement dans le dashboard">
                  <input
                    className="input"
                    value={name}
                    maxLength={80}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Ex : Furwalk Nancy"
                  />
                </Field>

                <Field label="Titre" hint={`${payload.title.length}/${ANNOUNCEMENT_LIMITS.title}`}>
                  <input
                    className="input"
                    value={payload.title}
                    maxLength={ANNOUNCEMENT_LIMITS.title}
                    onChange={(event) => patch({ title: event.target.value })}
                    placeholder="Titre de l'annonce"
                  />
                </Field>

                <Field
                  label="Description"
                  hint={`${payload.description.length}/${ANNOUNCEMENT_LIMITS.description}`}
                  help="Le markdown fonctionne : **gras**, *italique*, [lien](https://…)."
                >
                  <textarea
                    className="textarea"
                    rows={5}
                    value={payload.description}
                    maxLength={ANNOUNCEMENT_LIMITS.description}
                    onChange={(event) => patch({ description: event.target.value })}
                    placeholder="Informations principales de l'annonce, liens, horaires, etc..."
                  />
                </Field>

                <div className="form-row">
                  <Field label="Couleur de l'embed">
                    <div className="color-field">
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(payload.color) ? payload.color : "#F2A9C4"}
                        onChange={(event) => patch({ color: event.target.value })}
                        aria-label="Couleur"
                      />
                      <input
                        className="input"
                        value={payload.color}
                        maxLength={7}
                        onChange={(event) => patch({ color: event.target.value })}
                      />
                    </div>
                  </Field>
                  <Field label="Mention">
                    <div className="select-wrap">
                      <select
                        className="select"
                        value={payload.mention}
                        onChange={(event) =>
                          patch({ mention: event.target.value as AnnouncementPayload["mention"] })
                        }
                      >
                        <option value="none">Aucune</option>
                        <option value="here">@here</option>
                        <option value="everyone">@everyone</option>
                      </select>
                    </div>
                  </Field>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <ImageIcon size={13} /> mise en page
                  </span>
                  <h2>Mise en page de l'annonce</h2>
                </div>
              </div>
              <div className="form-grid">
                <Field label="Image principale" hint="URL https">
                  <input
                    className="input"
                    value={payload.imageUrl}
                    onChange={(event) => patch({ imageUrl: event.target.value })}
                    placeholder="https://…/banniere.png"
                  />
                </Field>
                <Field label="Miniature" hint="URL https">
                  <input
                    className="input"
                    value={payload.thumbnailUrl}
                    onChange={(event) => patch({ thumbnailUrl: event.target.value })}
                    placeholder="https://…/icone.png"
                  />
                </Field>
                <div className="form-row">
                  <Field label="Auteur">
                    <input
                      className="input"
                      value={payload.author}
                      maxLength={ANNOUNCEMENT_LIMITS.author}
                      onChange={(event) => patch({ author: event.target.value })}
                      placeholder="Ex : Le staff du serveur"
                    />
                  </Field>
                  <Field label="Pied de page">
                    <input
                      className="input"
                      value={payload.footer}
                      maxLength={ANNOUNCEMENT_LIMITS.footer}
                      onChange={(event) => patch({ footer: event.target.value })}
                      placeholder="Ex : A la prochaine !"
                    />
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Icône du pied de page" hint="URL https">
                    <input
                      className="input"
                      value={payload.footerIconUrl}
                      onChange={(event) => patch({ footerIconUrl: event.target.value })}
                      placeholder="https://…/patte.png"
                    />
                  </Field>
                  <div className="inline-field inline-field-bordered">
                    <div>
                      <strong>Horodatage</strong>
                      <p>Ajoute l&apos;heure de publication dans l&apos;embed.</p>
                    </div>
                    <Switch
                      checked={payload.timestamp}
                      onChange={(value) => patch({ timestamp: value })}
                      label="Horodatage"
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">champs</span>
                  <h2>Informations</h2>
                </div>
                <button
                  className="btn btn-secondary btn-small"
                  onClick={() =>
                    patch({
                      fields: [...payload.fields, { name: "", value: "", inline: true }],
                    })
                  }
                  disabled={payload.fields.length >= ANNOUNCEMENT_LIMITS.fields}
                >
                  <Plus size={14} /> Ajouter un champ de texte
                </button>
              </div>
              {payload.fields.length === 0 ? (
                <p className="muted-note">Par exemple : 'Date', 'Heure', 'Où'.</p>
              ) : (
                <div className="repeater">
                  {payload.fields.map((field, index) => (
                    <div className="repeater-row" key={index}>
                      <input
                        className="input"
                        placeholder="Nom du champ"
                        value={field.name}
                        maxLength={ANNOUNCEMENT_LIMITS.fieldName}
                        onChange={(event) => {
                          const fields = [...payload.fields];
                          fields[index] = { ...field, name: event.target.value };
                          patch({ fields });
                        }}
                      />
                      <input
                        className="input"
                        placeholder="Valeur"
                        value={field.value}
                        maxLength={ANNOUNCEMENT_LIMITS.fieldValue}
                        onChange={(event) => {
                          const fields = [...payload.fields];
                          fields[index] = { ...field, value: event.target.value };
                          patch({ fields });
                        }}
                      />
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={field.inline}
                          onChange={(event) => {
                            const fields = [...payload.fields];
                            fields[index] = { ...field, inline: event.target.checked };
                            patch({ fields });
                          }}
                        />
                        En ligne
                      </label>
                      <button
                        className="icon-btn"
                        onClick={() =>
                          patch({ fields: payload.fields.filter((_, i) => i !== index) })
                        }
                        aria-label="Supprimer le champ"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">boutons</span>
                  <h2>Liens sous l'annonce</h2>
                </div>
                <button
                  className="btn btn-secondary btn-small"
                  onClick={() =>
                    patch({ buttons: [...payload.buttons, { label: "", url: "", emoji: "" }] })
                  }
                  disabled={payload.buttons.length >= ANNOUNCEMENT_LIMITS.buttons}
                >
                  <Plus size={14} /> Ajouter un bouton
                </button>
              </div>
              {payload.buttons.length === 0 ? (
                <p className="muted-note">
                  Jusqu&apos;à {ANNOUNCEMENT_LIMITS.buttons} boutons de lien, cinq max par ligne.
                </p>
              ) : (
                <div className="repeater">
                  {payload.buttons.map((button, index) => (
                    <div className="repeater-row repeater-button" key={index}>
                      <input
                        className="input input-emoji"
                        placeholder="🐾"
                        value={button.emoji ?? ""}
                        maxLength={8}
                        onChange={(event) => {
                          const buttons = [...payload.buttons];
                          buttons[index] = { ...button, emoji: event.target.value };
                          patch({ buttons });
                        }}
                      />
                      <input
                        className="input"
                        placeholder="Libellé"
                        value={button.label}
                        maxLength={ANNOUNCEMENT_LIMITS.buttonLabel}
                        onChange={(event) => {
                          const buttons = [...payload.buttons];
                          buttons[index] = { ...button, label: event.target.value };
                          patch({ buttons });
                        }}
                      />
                      <input
                        className="input"
                        placeholder="https://…"
                        value={button.url}
                        onChange={(event) => {
                          const buttons = [...payload.buttons];
                          buttons[index] = { ...button, url: event.target.value };
                          patch({ buttons });
                        }}
                      />
                      <button
                        className="icon-btn"
                        onClick={() =>
                          patch({ buttons: payload.buttons.filter((_, i) => i !== index) })
                        }
                        aria-label="Supprimer le bouton"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card send-card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <Send size={13} /> envoi
                  </span>
                  <h2>Envoyer ou programmer</h2>
                </div>
              </div>
              <div className="form-grid">
                <Field label="Salon de destination">
                  <ChannelSelect
                    channels={channels}
                    value={channelId || null}
                    onChange={(value) => setChannelId(value ?? "")}
                    noneLabel="Choisir un salon…"
                  />
                </Field>
                <Field
                  label="Date et heure d'envoi"
                  hint="Optionnel"
                  help="Laisse vide pour publier immédiatement. L'heure est celle de ton navigateur."
                >
                  <input
                    className="input"
                    type="datetime-local"
                    value={sendAt}
                    onChange={(event) => setSendAt(event.target.value)}
                  />
                </Field>
              </div>
              <div className="send-actions">
                <button
                  className="btn btn-secondary"
                  onClick={() => void dispatch("test")}
                  disabled={sending !== null}
                >
                  <Send size={16} /> {sending === "test" ? "Envoi…" : "Envoyer un test"}
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => void dispatch("publish")}
                  disabled={sending !== null}
                >
                  <Megaphone size={16} />
                  {sending === "publish"
                    ? "Envoi…"
                    : sendAt
                      ? "Programmer l'annonce"
                      : "Publier maintenant"}
                </button>
                <button className="btn btn-secondary" onClick={() => void save()} disabled={saving}>
                  {saving ? "Enregistrement…" : selectedId ? "Enregistrer le modèle" : "Créer le modèle"}
                </button>
              </div>
              <p className="muted-note">
                Le test est envoyé directement.
              </p>
            </section>
          </div>

          <aside className="preview-column">
            <div className="preview-card preview-sticky">
              <div className="preview-head">
                <div>
                  <span className="eyebrow">
                    <Sparkles size={13} /> aperçu
                  </span>
                  <h3>Rendu Discord</h3>
                </div>
                <Badge tone="lav">Peux varier en fonction du theme de l'app client</Badge>
              </div>
              <DiscordPreview payload={payload} botName="Mochi" />
              <p className="preview-help">
                :3
              </p>
            </div>
          </aside>
        </div>
      ) : (
        <section className="card queue-card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <CalendarClock size={13} /> programmation
              </span>
              <h2>Prochains envois</h2>
            </div>
            <Badge tone="amber">{pending} en attente</Badge>
          </div>
          {queue.length === 0 ? (
            <EmptyState
              icon={<CalendarClock size={22} />}
              title="Rien de programmé"
              text="Aucune annonce prévu pour l'envoi"
              action={
                <button className="btn btn-secondary btn-small" onClick={() => setTab("templates")}>
                  Retour aux modèles
                </button>
              }
            />
          ) : (
            <ul className="queue-list">
              {queue.map((item) => {
                const status = STATUS_LABELS[item.status] ?? STATUS_LABELS.pending!;
                return (
                  <li key={item.id}>
                    <span className="queue-icon">📣</span>
                    <div className="queue-main">
                      <strong>{item.payload.title || "Annonce sans titre"}</strong>
                      <span>
                        <span className="queue-channel">
                          # {channels.find((channel) => channel.id === item.channelId)?.name ?? item.channelId}
                        </span>{" "}
                        · {formatDateTime(item.sendAt)}
                      </span>
                      {item.error ? <small className="queue-error">{item.error}</small> : null}
                    </div>
                    <Badge tone={status.tone}>{status.label}</Badge>
                    {item.status === "pending" ? (
                      <button
                        className="btn btn-danger btn-small"
                        onClick={() => void cancelScheduled(item.id)}
                      >
                        Annuler
                      </button>
                    ) : (
                      <span className="queue-time">{item.sentAt ? timeAgo(item.sentAt) : "—"}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <Toast toast={toast} />
    </div>
  );
}
