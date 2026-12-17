import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/http";
import { PERMIT_FLOW, type PermitStatus } from "../domain/types";
import { describeError } from "./errorText";


export function StatusBadge({ status }: { status: PermitStatus }) {
  const { t } = useTranslation();
  return <span className={`status status--${status.toLowerCase()}`}>{t(`status.${status}`)}</span>;
}

export function StatusStepper({ status }: { status: PermitStatus }) {
  const { t } = useTranslation();
  const currentIndex = PERMIT_FLOW.indexOf(status);
  const terminal = currentIndex < 0;
  return (
    <ol className={`stepper ${terminal ? "stepper--terminal" : ""}`} aria-label={t(`status.${status}`)}>
      {PERMIT_FLOW.map((step, index) => {
        const state = terminal ? "todo" : index < currentIndex ? "done" : index === currentIndex ? "current" : "todo";
        return (
          <li key={step} className={`stepper__step stepper__step--${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="stepper__dot" aria-hidden="true" />
            <span className="stepper__label">{t(`status.${step}`)}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function ErrorBanner({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) {
    return null;
  }
  const described = describeError(error);
  return (
    <div className={`banner banner--error ${described.gate ? "banner--gate" : ""}`} role="alert">
      <strong className="banner__code">{described.code}</strong>
      <span>{t(described.key, { code: described.code, defaultValue: described.fallback })}</span>
      {described.conflicts.length > 0 && <span className="banner__detail">{t("errors.conflicts", { list: described.conflicts.join(", ") })}</span>}
      {error instanceof ApiError && !described.known && <span className="banner__detail">{error.message}</span>}
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  const id = `section-${title.replace(/\W+/g, "-")}`;
  return (
    <section className="card" aria-labelledby={id}>
      <header className="card__header">
        <h2 id={id}>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
