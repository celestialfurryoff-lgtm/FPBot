import type { AnnouncementPayload } from "@mochi/shared";

export function DiscordPreview({
  payload,
  botName = "Mochi",
  botAvatar,
}: {
  payload: AnnouncementPayload;
  botName?: string;
  botAvatar?: string;
}) {
  const title = payload.title?.trim();
  const description = payload.description?.trim();
  const footer = payload.footer?.trim();
  const fields = payload.fields.filter((field) => field.name.trim() && field.value.trim());
  const buttons = payload.buttons.filter((button) => button.label.trim() && button.url.trim());
  const empty = !title && !description && fields.length === 0;

  return (
    <div className="dc-message">
      <div className="dc-avatar">
        {botAvatar ? <img src={botAvatar} alt="" /> : <span>🐾</span>}
      </div>
      <div className="dc-body">
        <div className="dc-meta">
          <strong>{botName}</strong>
          <span className="dc-bot-tag">APP</span>
          <span className="dc-time">aujourd&apos;hui à {new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        {payload.mention !== "none" ? (
          <span className="dc-mention">{payload.mention === "everyone" ? "@everyone" : "@here"}</span>
        ) : null}
        <div className="dc-embed" style={{ borderLeftColor: payload.color }}>
          <div className="dc-embed-grid">
            <div className="dc-embed-main">
              {payload.author?.trim() ? <span className="dc-author">{payload.author}</span> : null}
              {title ? <h4>{title}</h4> : null}
              {description ? (
                <p style={{ whiteSpace: "pre-line" }}>{description}</p>
              ) : null}
              {fields.length > 0 ? (
                <div className="dc-fields">
                  {fields.map((field, index) => (
                    <div key={index} className={field.inline ? "dc-field is-inline" : "dc-field"}>
                      <span>{field.name}</span>
                      <p>{field.value}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              {payload.imageUrl?.trim() ? (
                <img className="dc-image" src={payload.imageUrl} alt="Image de l'annonce" />
              ) : null}
              {footer || payload.timestamp ? (
                <div className="dc-footer">
                  {payload.footerIconUrl?.trim() ? (
                    <img src={payload.footerIconUrl} alt="" />
                  ) : null}
                  <span>{footer ?? "\u00A0"}</span>
                  {payload.timestamp ? <span>· {new Date().toLocaleDateString("fr-FR")}</span> : null}
                </div>
              ) : null}
            </div>
            {payload.thumbnailUrl?.trim() ? (
              <img className="dc-thumb" src={payload.thumbnailUrl} alt="Miniature de l'annonce" />
            ) : null}
          </div>
        </div>
        {buttons.length > 0 ? (
          <div className="dc-buttons">
            {buttons.map((button, index) => (
              <span key={index} className="dc-button">
                {button.emoji ? `${button.emoji} ` : ""}
                {button.label}
              </span>
            ))}
          </div>
        ) : null}
        {empty ? (
          <p className="dc-empty">L&apos;aperçu de ton annonce apparaîtra ici, en direct 🐾</p>
        ) : null}
      </div>
    </div>
  );
}
