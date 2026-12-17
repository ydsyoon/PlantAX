import { useTranslation } from "react-i18next";
import { useLive } from "../app/services";
import { describeEnvelope } from "./uiLogic";

export function EventFeed() {
  const { t, i18n } = useTranslation();
  const events = useLive((state) => state.recentEvents);
  const time = new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <section className="event-feed" aria-labelledby="event-feed-title">
      <h2 id="event-feed-title">{t("events.title")}</h2>
      {events.length === 0 ? (
        <p className="muted small">{t("events.empty")}</p>
      ) : (
        <ol aria-live="polite">
          {events.slice(0, 6).map((envelope, index) => {
            const description = describeEnvelope(envelope);
            return (
              <li key={`${envelope.ts}-${index}`} className={`event tone-${description.tone}`}>
                <time className="num muted">{time.format(envelope.ts)}</time>
                <span className="chip">{t(`events.${envelope.kind}`)}</span>
                <strong>{description.target}</strong>
                <span className="event__text">{description.text}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
