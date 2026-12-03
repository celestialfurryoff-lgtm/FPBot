import { useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Activity, CalendarDays, Pencil, Plus, Radio, Sparkles, Trash2 } from "lucide-react";
import {
  DEFAULT_PRESENCE,
  PRESENCE_ACTIVITIES,
  PRESENCE_STATUSES,
  WEEKDAYS,
  formatMinute,
  type PresenceActivity,
  type PresenceConfig,
  type PresenceProfile,
  type PresenceSlot,
  type PresenceStatus,
} from "@mochi/shared";
import { api, type PresenceInput } from "../api.js";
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

const STATUS_LABELS: Record<PresenceStatus, string> = {
  online: "En ligne",
  idle: "Inactif",
  dnd: "Ne pas déranger",
  invisible: "Invisible",
};

const ACTIVITY_LABELS: Record<PresenceActivity, string> = {
  custom: "Statut personnalisé",
  playing: "Joue à",
  listening: "Écoute",
  watching: "Regarde",
  competing: "Participe à",
};

const ACTIVITY_VERBS: Record<PresenceActivity, string> = {
  custom: "",
  playing: "Joue à",
  listening: "Écoute",
  watching: "Regarde",
  competing: "Participe à",
};

function minutesFromTime(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return Math.max(0, Math.min(1439, (hours || 0) * 60 + (minutes || 0)));
}

function rangeLabel(slot: PresenceSlot): string {
  return `${formatMinute(slot.startMinute)} → ${formatMinute(slot.endMinute)}`;
}

function activityLine(profile: PresenceProfile): string {
  if (profile.activity === "custom") return profile.state || profile.name || "Aucun texte";
  const name = profile.name || "…";
  return `${ACTIVITY_VERBS[profile.activity]} ${name}`;
}

function PresencePreview({ profile, title }: { profile: PresenceProfile; title: string }) {
  return (
    <div className={`presence-preview status-${profile.status}`}>
      <span className="presence-dot" />
      <div>
        <span className="presence-title">{title}</span>
        <strong>{activityLine(profile)}</strong>
        {profile.activity !== "custom" && (profile.details || profile.state) ? (
          <span className="presence-sub">
            {[profile.details, profile.state].filter(Boolean).join(" · ")}
          </span>
        ) : null}
        {(profile.largeText || profile.smallText) ? (
          <span className="presence-sub">
            {[profile.largeText, profile.smallText].filter(Boolean).join(" · ")}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function PresenceFields({
  value,
  onChange,
}: {
  value: PresenceProfile;
  onChange: (profile: PresenceProfile) => void;
}) {
  const patch = (changes: Partial<PresenceProfile>) => onChange({ ...value, ...changes });
  return (
    <div className="form-grid">
      <div className="form-row">
        <Field label="Statut" help="La pastille affichée sur le bot.">
          <div className="select-wrap">
            <select
              className="select"
              value={value.status}
              onChange={(event) => patch({ status: event.target.value as PresenceStatus })}
            >
              {PRESENCE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
        </Field>
        <Field label="Type d'activité" help="Statut perso, jeu, écoute, film…">
          <div className="select-wrap">
            <select
              className="select"
              value={value.activity}
              onChange={(event) => patch({ activity: event.target.value as PresenceActivity })}
            >
              {PRESENCE_ACTIVITIES.map((activity) => (
                <option key={activity} value={activity}>
                  {ACTIVITY_LABELS[activity]}
                </option>
              ))}
            </select>
          </div>
        </Field>
      </div>

      <div className="form-row">
        <Field
          label="Nom de l'activité"
          hint={value.activity === "custom" ? "Ignoré en statut perso" : "128 caractères max"}
        >
          <input
            className="input"
            value={value.name}
            maxLength={128}
            placeholder="Mochi"
            onChange={(event) => patch({ name: event.target.value })}
          />
        </Field>
        <Field label="Ligne principale" hint="details" help="Sous le nom de l'activité.">
          <input
            className="input"
            value={value.details}
            maxLength={128}
            placeholder="Ex : dans son plaid"
            onChange={(event) => patch({ details: event.target.value })}
          />
        </Field>
      </div>

      <div className="form-row">
        <Field
          label="Ligne secondaire / texte perso"
          hint="state"
          help={
            value.activity === "custom"
              ? "C'est le texte du statut personnalisé."
              : "Affiché sous la ligne principale."
          }
        >
          <input
            className="input"
            value={value.state}
            maxLength={128}
            placeholder="des patpats plein la poche 🐾"
            onChange={(event) => patch({ state: event.target.value })}
          />
        </Field>
        <Field label="Lien" hint="Optionnel" help="Utilisé par les activités qui acceptent une URL.">
          <input
            className="input"
            value={value.url}
            maxLength={512}
            placeholder="https://…"
            onChange={(event) => patch({ url: event.target.value })}
          />
        </Field>
      </div>

      <div className="form-row">
        <Field label="Grande image" hint="URL" help="Image carrée affichée à droite de l'activité.">
          <input
            className="input"
            value={value.largeImage}
            maxLength={512}
            placeholder="https://…/grande.png"
            onChange={(event) => patch({ largeImage: event.target.value })}
          />
        </Field>
        <Field label="Texte de la grande image">
          <input
            className="input"
            value={value.largeText}
            maxLength={128}
            placeholder="Au survol"
            onChange={(event) => patch({ largeText: event.target.value })}
          />
        </Field>
      </div>

      <div className="form-row">
        <Field label="Petite image" hint="URL">
          <input
            className="input"
            value={value.smallImage}
            maxLength={512}
            placeholder="https://…/petite.png"
            onChange={(event) => patch({ smallImage: event.target.value })}
          />
        </Field>
        <Field label="Texte de la petite image">
          <input
            className="input"
            value={value.smallText}
            maxLength={128}
            placeholder="Au survol"
            onChange={(event) => patch({ smallText: event.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}

export default function Presence() {
  const { guild } = useOutletContext<GuildOutletContext>();
  const [config, setConfig] = useState<PresenceConfig | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [base, setBase] = useState<PresenceProfile>(DEFAULT_PRESENCE);
  const [slots, setSlots] = useState<PresenceSlot[]>([]);
  const [draft, setDraft] = useState<PresenceSlot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast, show } = useToast();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .presence(guild.id)
      .then((response) => {
        if (cancelled) return;
        setConfig(response.presence);
        setEnabled(response.presence.enabled);
        setBase(response.presence.base);
        setSlots(response.presence.slots);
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

  const days = useMemo(
    () =>
      WEEKDAYS.map((label, index) => ({
        label,
        index,
        slots: slots
          .filter((slot) => slot.weekday === index)
          .sort((a, b) => a.startMinute - b.startMinute),
      })),
    [slots],
  );

  const startNew = (weekday: number) => {
    setDraft({
      id: crypto.randomUUID(),
      weekday,
      startMinute: 9 * 60,
      endMinute: 12 * 60,
      label: "",
      enabled: true,
      profile: { ...base },
    });
  };

  const startEdit = (slot: PresenceSlot) => setDraft({ ...slot, profile: { ...slot.profile } });

  const commitDraft = () => {
    if (!draft) return;
    if (draft.endMinute <= draft.startMinute) {
      show("L'heure de fin doit suivre l'heure de début", "error");
      return;
    }
    setSlots((current) => [...current.filter((slot) => slot.id !== draft.id), draft]);
    setDraft(null);
  };

  const removeSlot = (id: string) => {
    setSlots((current) => current.filter((slot) => slot.id !== id));
    if (draft?.id === id) setDraft(null);
  };

  const save = async () => {
    for (let day = 0; day < WEEKDAYS.length; day++) {
      const ordered = slots
        .filter((slot) => slot.weekday === day && slot.enabled)
        .sort((a, b) => a.startMinute - b.startMinute);
      for (let index = 1; index < ordered.length; index++) {
        if (ordered[index]!.startMinute < ordered[index - 1]!.endMinute) {
          show(`Deux créneaux se chevauchent le ${WEEKDAYS[day]!.toLowerCase()}`, "error");
          return;
        }
      }
    }
    const input: PresenceInput = { enabled, base, slots };
    setSaving(true);
    try {
      const response = await api.updatePresence(guild.id, input);
      setConfig(response.presence);
      setEnabled(response.presence.enabled);
      setBase(response.presence.base);
      setSlots(response.presence.slots);
      show(
        response.applied
          ? "Présence enregistrée et appliquée 🌿"
          : "Présence enregistrée. Elle s'appliquera au prochain tick du bot.",
      );
    } catch (err) {
      show((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner label="On consulte l'emploi du temps…" />;
  if (error || !config) {
    return (
      <EmptyState
        icon={<Activity size={22} />}
        title="Impossible de charger la présence"
        text={error ?? "Réessaie dans un instant."}
      />
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="rich presence"
        title="Ce que Mochi raconte"
        subtitle="Statut, activité, images : règle la présence de base et les créneaux qui la remplacent au fil de la semaine."
        actions={
          <div className="switch-line">
            <span>{enabled ? "Planning actif" : "Présence figée"}</span>
            <Switch checked={enabled} onChange={setEnabled} label="Activer la présence planifiée" />
          </div>
        }
      />

      <div className="split-grid split-even">
        <section className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <Sparkles size={13} /> présence de base
              </span>
              <h2>Le profil par défaut</h2>
            </div>
          </div>
          <PresenceFields value={base} onChange={setBase} />
        </section>

        <section className="card preview-sticky">
          <div className="card-head">
            <div>
              <span className="eyebrow">
                <Radio size={13} /> aperçu
              </span>
              <h2>Vu de Discord</h2>
            </div>
          </div>
          <PresencePreview profile={base} title="Présence de base" />
          <p className="muted-note">
            Les images doivent être des URL publiques. Discord limite les textes à 128 caractères.
          </p>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <span className="eyebrow">
              <CalendarDays size={13} /> emploi du temps
            </span>
            <h2>La semaine de présence</h2>
          </div>
          <span className="soft-pill">{slots.length} créneau{slots.length > 1 ? "x" : ""}</span>
        </div>

        {draft ? (
          <div className="slot-editor">
            <div className="form-row">
              <Field label="Jour">
                <div className="select-wrap">
                  <select
                    className="select"
                    value={draft.weekday}
                    onChange={(event) => setDraft({ ...draft, weekday: Number(event.target.value) })}
                  >
                    {WEEKDAYS.map((label, index) => (
                      <option key={label} value={index}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </Field>
              <Field label="Nom du créneau" hint="Optionnel">
                <input
                  className="input"
                  value={draft.label}
                  maxLength={60}
                  placeholder="Ex : soirée jeux"
                  onChange={(event) => setDraft({ ...draft, label: event.target.value })}
                />
              </Field>
            </div>
            <div className="form-row">
              <Field label="Début">
                <input
                  className="input"
                  type="time"
                  value={formatMinute(draft.startMinute)}
                  onChange={(event) =>
                    setDraft({ ...draft, startMinute: minutesFromTime(event.target.value) })
                  }
                />
              </Field>
              <Field label="Fin">
                <input
                  className="input"
                  type="time"
                  value={formatMinute(draft.endMinute)}
                  onChange={(event) =>
                    setDraft({ ...draft, endMinute: minutesFromTime(event.target.value) })
                  }
                />
              </Field>
            </div>

            <PresenceFields
              value={draft.profile}
              onChange={(profile) => setDraft({ ...draft, profile })}
            />
            <PresencePreview
              profile={draft.profile}
              title={`${WEEKDAYS[draft.weekday]} ${rangeLabel(draft)}`}
            />

            <div className="slot-editor-actions">
              <button className="btn btn-ghost" onClick={() => setDraft(null)}>
                Annuler
              </button>
              <button className="btn btn-primary" onClick={commitDraft}>
                <Plus size={16} /> Garder ce créneau
              </button>
            </div>
          </div>
        ) : null}

        <div className="week-grid">
          {days.map((day) => (
            <div className="week-day" key={day.label}>
              <div className="week-day-head">
                <strong>{day.label}</strong>
                <button
                  className="icon-btn"
                  onClick={() => startNew(day.index)}
                  title={`Ajouter un créneau le ${day.label.toLowerCase()}`}
                >
                  <Plus size={15} />
                </button>
              </div>
              {day.slots.length === 0 ? (
                <p className="week-empty">Présence de base</p>
              ) : (
                day.slots.map((slot) => (
                  <div className={`slot ${slot.enabled ? "" : "is-off"}`} key={slot.id}>
                    <div className="slot-main">
                      <span className="slot-time">{rangeLabel(slot)}</span>
                      <span className="slot-label">{slot.label || activityLine(slot.profile)}</span>
                      <span className="slot-meta">
                        {STATUS_LABELS[slot.profile.status]} · {ACTIVITY_LABELS[slot.profile.activity]}
                      </span>
                    </div>
                    <div className="slot-actions">
                      <Switch
                        checked={slot.enabled}
                        onChange={(value) =>
                          setSlots((current) =>
                            current.map((item) =>
                              item.id === slot.id ? { ...item, enabled: value } : item,
                            ),
                          )
                        }
                        label={`Activer le créneau ${rangeLabel(slot)}`}
                      />
                      <button className="icon-btn" onClick={() => startEdit(slot)} title="Modifier">
                        <Pencil size={14} />
                      </button>
                      <button
                        className="icon-btn"
                        onClick={() => removeSlot(slot.id)}
                        title="Supprimer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
      </section>

      <SaveBar
        saving={saving}
        onSave={() => void save()}
        hint="Le bot applique le créneau en cours dans les 20 secondes, et immédiatement après l'enregistrement."
      />
      <Toast toast={toast} />
    </div>
  );
}
