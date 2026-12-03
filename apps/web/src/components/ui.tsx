import { useState, type ReactNode } from "react";
import { AlertCircle, Check, ChevronDown, Loader2, Sparkles } from "lucide-react";
import type { GuildChannel } from "../api.js";
import type { ToastState } from "../hooks/useToast.js";
import { channelLabel, initials } from "../utils.js";

export function Avatar({
  src,
  name,
  size = 40,
  className = "",
}: {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        className={`avatar ${className}`}
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      className={`avatar avatar-fallback ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(11, size * 0.36) }}
      aria-hidden="true"
    >
      {initials(name) || "?"}
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? "is-on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

export function Field({
  label,
  hint,
  help,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  help?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`field ${className}`}>
      <div className="field-head">
        <label>{label}</label>
        {hint ? <span className="field-hint">{hint}</span> : null}
      </div>
      {children}
      {help ? <p className="field-help">{help}</p> : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function ChannelSelect({
  channels,
  value,
  onChange,
  allowNone = true,
  noneLabel = "Aucun salon",
}: {
  channels: GuildChannel[];
  value: string | null;
  onChange: (value: string | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  return (
    <div className="select-wrap">
      <select
        className="select"
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
      >
        {allowNone ? <option value="">{noneLabel}</option> : null}
        {channels.map((channel) => (
          <option key={channel.id} value={channel.id}>
            {channelLabel(channel.name)}
          </option>
        ))}
      </select>
      <ChevronDown size={16} className="select-chevron" aria-hidden="true" />
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "rose" | "mint" | "lav" | "amber" | "danger";
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function StatCard({
  icon,
  label,
  value,
  hint,
  tone = "rose",
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "rose" | "lav" | "mint" | "amber" | "blue";
}) {
  return (
    <div className="stat-card">
      <span className={`stat-icon stat-${tone}`}>{icon}</span>
      <div>
        <span className="stat-label">{label}</span>
        <strong className="stat-value">{value}</strong>
        {hint ? <span className="stat-hint">{hint}</span> : null}
      </div>
    </div>
  );
}

export function SaveBar({
  saving,
  onSave,
  hint,
  label = "Enregistrer",
  extra,
  disabled,
}: {
  saving: boolean;
  onSave: () => void;
  hint?: string;
  label?: string;
  extra?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="save-bar">
      <div className="save-bar-text">
        <Sparkles size={16} aria-hidden="true" />
        <span>{hint ?? "Les changements sont enregistrés dans la base du bot."}</span>
      </div>
      <div className="save-bar-actions">
        {extra}
        <button className="btn btn-primary" onClick={onSave} disabled={saving || disabled}>
          {saving ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
          {saving ? "Un instant…" : label}
        </button>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon?: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon ?? <Sparkles size={22} />}</span>
      <h3>{title}</h3>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}

export function Spinner({ label = "Chargement…" }: { label?: string }) {
  return (
    <div className="loading-block">
      <Loader2 size={22} className="spin" />
      <span>{label}</span>
    </div>
  );
}

export function Toast({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.tone}`} role="status">
      {toast.tone === "success" ? <Check size={16} /> : <AlertCircle size={16} />}
      <span>{toast.message}</span>
    </div>
  );
}

export function StatusDot({ online }: { online: boolean }) {
  return <span className={`status-dot ${online ? "is-online" : "is-offline"}`} aria-hidden="true" />;
}
