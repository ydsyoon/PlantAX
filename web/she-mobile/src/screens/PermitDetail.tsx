import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useCurrentUser, useServices } from "../app/services";
import { permitActions } from "../auth/roles";
import { ErrorBanner, Section, StatusBadge, StatusStepper } from "../components/common";
import { formatDateTime } from "../components/errorText";
import type { Permit, PermitAction } from "../domain/types";

type ServerAction = Exclude<PermitAction, "GAS_TEST" | "LOTO" | "REJECT">;

export function PermitDetail({ permitNo, navigate }: { permitNo: string; navigate: (path: string) => void }) {
  const { t, i18n } = useTranslation();
  const { api } = useServices();
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const permit = useQuery({
    queryKey: ["permit", permitNo],
    queryFn: () => api.permit(permitNo),
    refetchInterval: (query) => (query.state.data?.status === "REQUESTED" ? 1500 : 15_000)
  });

  const refresh = async (updated?: Permit) => {
    if (updated?.permitNo) {
      queryClient.setQueryData(["permit", permitNo], updated);
    }
    await queryClient.invalidateQueries({ queryKey: ["permit", permitNo] });
    await queryClient.invalidateQueries({ queryKey: ["permits"] });
  };

  const run = useMutation({
    mutationFn: async (action: ServerAction | "REJECT") => {
      switch (action) {
        case "CONFIRM_RISK":
          return api.confirmRisk(permitNo);
        case "APPROVE":
          return api.approve(permitNo);
        case "REJECT":
          return api.reject(permitNo, reason);
        case "START":
          return api.transition(permitNo, "start");
        case "CLOSE":
          return api.transition(permitNo, "close");
        case "CANCEL":
          return api.transition(permitNo, "cancel");
      }
    },
    onMutate: () => setNotice(null),
    onSuccess: async (updated, action) => {
      setNotice(t("action.done", { action: t(`action.${action}`) }));
      setRejecting(false);
      await refresh(updated);
    },
    onError: async () => {
      await refresh();
    }
  });

  if (permit.isPending) {
    return <p className="screen muted">{t("app.loading")}</p>;
  }
  if (permit.isError || !permit.data) {
    return (
      <div className="screen">
        <ErrorBanner error={permit.error} />
      </div>
    );
  }
  const data = permit.data;
  const actions = permitActions(user, data);
  const onAction = (action: PermitAction) => {
    if (action === "GAS_TEST") {
      navigate(`/permits/${data.permitNo}/gas-test`);
    } else if (action === "LOTO") {
      navigate(`/permits/${data.permitNo}/loto`);
    } else if (action === "REJECT") {
      setRejecting(true);
    } else {
      run.mutate(action);
    }
  };
  const ra = data.riskAssessment;

  return (
    <div className="screen">
      <header className="detail-header">
        <div>
          <p className="eyebrow">
            {data.equipmentId} · {t(`workType.${data.workType}`)}
          </p>
          <h1 className="screen__title">{data.permitNo}</h1>
          <p>{data.description}</p>
        </div>
        <StatusBadge status={data.status} />
      </header>
      <StatusStepper status={data.status} />

      {data.simopsConflicts.length > 0 && (
        <div className="banner banner--warn" role="note">
          <strong>{t("permits.simops")}</strong>
          <span>{data.simopsConflicts.map((conflict) => `${conflict.permitNo} (${t(`status.${conflict.status}`)})`).join(", ")}</span>
        </div>
      )}

      <ErrorBanner error={run.error} />
      {notice && (
        <div className="banner banner--ok" role="status">
          {notice}
        </div>
      )}

      {actions.length > 0 && (
        <div className="action-bar">
          {actions.map(({ action, allowed, missingRoles }) => (
            <button
              key={action}
              type="button"
              className={`button ${action === "APPROVE" ? "button--primary" : action === "REJECT" || action === "CANCEL" ? "button--danger" : ""}`}
              disabled={!allowed || run.isPending}
              onClick={() => onAction(action)}
              title={allowed ? undefined : t("action.requiresRole", { roles: missingRoles.join("/") })}
            >
              {t(`action.${action}`)}
              {!allowed && <small className="button__hint">{t("action.requiresRole", { roles: missingRoles.join("/") })}</small>}
            </button>
          ))}
        </div>
      )}

      {rejecting && (
        <form
          className="card form"
          onSubmit={(event) => {
            event.preventDefault();
            run.mutate("REJECT");
          }}
        >
          <label>
            {t("permits.rejectReason")}
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} required rows={3} />
          </label>
          <button type="submit" className="button button--danger" disabled={run.isPending || reason.trim() === ""}>
            {t("permits.rejectConfirm")}
          </button>
        </form>
      )}

      <Section title={t("permits.risk")} aside={ra && <span className={ra.confirmed ? "chip chip--ok" : "chip chip--warn"}>{ra.confirmed ? t("permits.riskConfirmed") : t("permits.riskUnconfirmed")}</span>}>
        {!ra ? (
          <p className="muted">{t("permits.riskPending")}</p>
        ) : (
          <div className="risk">
            <h3>{t("permits.hazards")}</h3>
            <ul>{ra.hazards.map((item) => <li key={item}>{item}</li>)}</ul>
            <h3>{t("permits.controls")}</h3>
            <ul>{ra.controls.map((item) => <li key={item}>{item}</li>)}</ul>
            <h3>{t("permits.ppe")}</h3>
            <p className="chips">{ra.requiredPpe.map((item) => <span key={item} className="chip">{item}</span>)}</p>
            <p className="muted small">
              {t("permits.sources")}: {ra.sources.map((source) => source.title).join(", ") || "—"} · {t("permits.model")}: {ra.model}
            </p>
          </div>
        )}
      </Section>

      <Section title={t("permits.gasTests")}>
        {data.gasTests.length === 0 ? (
          <p className="muted">{t("permits.none")}</p>
        ) : (
          <ul className="rows">
            {[...data.gasTests].reverse().map((test) => (
              <li key={test.id} className={`row row--${test.result.toLowerCase()}`}>
                <span className={`result result--${test.result.toLowerCase()}`}>{test.result}</span>
                <span className="num">
                  H2S {test.h2sPpm} · LEL {test.lelPct} · O2 {test.o2Pct}
                </span>
                <span className="muted small">
                  {test.measuredBy} · {formatDateTime(test.measuredAt, i18n.language)}
                </span>
                {test.violations.length > 0 && <span className="violations">{test.violations.join(" · ")}</span>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("permits.loto")}>
        {data.lotoPoints.length === 0 ? (
          <p className="muted">{t("permits.none")}</p>
        ) : (
          <ul className="rows">
            {data.lotoPoints.map((point) => (
              <li key={`${point.tag}-${point.lockNo}`} className="row">
                <strong>{point.tag}</strong>
                <span>
                  {t(`loto.types.${point.isolationType}`)} · {point.lockNo}
                </span>
                <span className="muted small">{point.verifiedBy}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("permits.history")}>
        <ol className="timeline">
          {data.history.map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
              <span className="muted small">{formatDateTime(entry.at, i18n.language)}</span>
              <span>
                {entry.from ? `${t(`status.${entry.from}`)} → ` : ""}
                {t(`status.${entry.to}`)}
              </span>
              <span className="muted small">
                {entry.by}
                {entry.comment ? ` · ${entry.comment}` : ""}
              </span>
            </li>
          ))}
        </ol>
        <p className="muted small">
          {t("permits.requestedBy")}: {data.requestedBy} · {t("permits.planned")}: {formatDateTime(data.plannedStart, i18n.language)} – {formatDateTime(data.plannedEnd, i18n.language)}
          {data.workOrderNo ? ` · ${t("permits.workOrder")}: ${data.workOrderNo}` : ""}
        </p>
      </Section>
    </div>
  );
}
