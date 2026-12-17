import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useOnline, useOutboxItems, useOutboxSync } from "../app/hooks";
import { useServices } from "../app/services";
import { formatDateTime } from "../components/errorText";

export function OutboxScreen() {
  const { t, i18n } = useTranslation();
  const { outbox } = useServices();
  const items = useOutboxItems();
  const online = useOnline();
  const sync = useOutboxSync();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="screen">
      <h1 className="screen__title">{t("outbox.title")}</h1>
      <button
        type="button"
        className="button button--primary button--block"
        disabled={!online || items.every((item) => item.status !== "PENDING")}
        onClick={async () => {
          const summary = await sync();
          setMessage(t("outbox.synced", { count: summary.sent.length }));
        }}
      >
        {t("outbox.syncNow")}
      </button>
      {message && (
        <p className="banner banner--ok" role="status">
          {message}
        </p>
      )}
      {items.length === 0 ? (
        <p className="muted empty">{t("outbox.empty")}</p>
      ) : (
        <ul className="rows">
          {items.map((item) => (
            <li key={item.id} className={`row row--${item.status.toLowerCase()}`}>
              <span className="row__top">
                <strong>
                  {t(`outbox.kinds.${item.kind}`)} · {item.permitNo}
                </strong>
                <span className={`chip ${item.status === "FAILED" ? "chip--bad" : "chip--warn"}`}>{t(`outbox.${item.status === "FAILED" ? "failed" : "pending"}`)}</span>
              </span>
              <span className="muted small">
                {formatDateTime(new Date(item.createdAt).toISOString(), i18n.language)} · {item.attempts}×
              </span>
              {item.lastError && (
                <span className="violations">
                  {item.lastError.code}: {item.lastError.message}
                </span>
              )}
              <span className="row__actions">
                {item.status === "FAILED" && (
                  <button type="button" className="button" onClick={() => void outbox.retry(item.id)}>
                    {t("outbox.retry")}
                  </button>
                )}
                <button type="button" className="button button--ghost" onClick={() => void outbox.remove(item.id)}>
                  {t("outbox.discard")}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
