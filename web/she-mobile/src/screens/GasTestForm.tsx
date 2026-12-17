import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSubmitOrQueue } from "../app/hooks";
import { useCurrentUser, useServices } from "../app/services";
import { gasTestPath } from "../api/sheApi";
import { ErrorBanner, StatusBadge } from "../components/common";
import { evaluateGasGate, parseReading } from "../domain/gasGate";
import type { GasTestRequest, GasTestResponse } from "../domain/types";
import type { SubmitOutcome } from "../offline/outbox";
import { DETECTOR_CHOICES } from "./formLogic";

export function GasTestForm({ permitNo, navigate }: { permitNo: string; navigate: (path: string) => void }) {
  const { t } = useTranslation();
  const { api } = useServices();
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const submitOrQueue = useSubmitOrQueue();
  const permit = useQuery({ queryKey: ["permit", permitNo], queryFn: () => api.permit(permitNo) });
  const [h2s, setH2s] = useState("");
  const [lel, setLel] = useState("");
  const [o2, setO2] = useState("");
  const [detectorId, setDetectorId] = useState<string>(DETECTOR_CHOICES[0]);
  const [measuredBy, setMeasuredBy] = useState(user.username);
  const [outcome, setOutcome] = useState<SubmitOutcome<GasTestResponse> | null>(null);
  const workType = permit.data?.workType ?? "COLD";
  const readings = { h2sPpm: parseReading(h2s), lelPct: parseReading(lel), o2Pct: parseReading(o2) };
  const preview = evaluateGasGate(readings, workType);

  const submit = useMutation({
    mutationFn: () => {
      const body: GasTestRequest = {
        h2sPpm: readings.h2sPpm ?? 0,
        lelPct: readings.lelPct ?? 0,
        o2Pct: readings.o2Pct ?? 0,
        measuredBy: measuredBy.trim(),
        detectorId
      };
      return submitOrQueue({ kind: "GAS_TEST", permitNo, path: gasTestPath(permitNo), body }, () => api.submitGasTest(permitNo, body));
    },
    onSuccess: async (result) => {
      setOutcome(result);
      await queryClient.invalidateQueries({ queryKey: ["permit", permitNo] });
      await queryClient.invalidateQueries({ queryKey: ["permits"] });
    }
  });

  const checkValue = (gas: "H2S" | "LEL" | "O2") => preview.checks.find((check) => check.gas === gas);
  const field = (gas: "H2S" | "LEL" | "O2", label: string, value: string, setValue: (value: string) => void) => {
    const check = checkValue(gas);
    const state = check?.ok === null ? "" : check?.ok ? "ok" : "bad";
    return (
      <label className={`gas-field gas-field--${state}`}>
        <span>{label}</span>
        <input inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} aria-invalid={check?.ok === false} required />
        <small className="muted">{t("gas.limit", { limit: check?.limit })}</small>
      </label>
    );
  };

  return (
    <form
      className="screen form"
      onSubmit={(event) => {
        event.preventDefault();
        submit.mutate();
      }}
    >
      <header className="detail-header">
        <div>
          <p className="eyebrow">{permitNo}</p>
          <h1 className="screen__title">{t("gas.title")}</h1>
        </div>
        {permit.data && <StatusBadge status={permit.data.status} />}
      </header>
      {workType === "HOT" && <p className="banner banner--info">{t("gas.hotNote")}</p>}
      <div className="grid-3">
        {field("H2S", t("gas.h2s"), h2s, setH2s)}
        {field("LEL", t("gas.lel"), lel, setLel)}
        {field("O2", t("gas.o2"), o2, setO2)}
      </div>
      <div className={`gate-preview gate-preview--${preview.result?.toLowerCase() ?? "incomplete"}`} role="status" aria-live="polite">
        <strong>{t("gas.preview")}</strong>
        <span>{preview.result === "PASS" ? t("gas.previewPass") : preview.result === "FAIL" ? t("gas.previewFail") : t("gas.previewIncomplete")}</span>
        {preview.violations.length > 0 && (
          <ul>
            {preview.violations.map((violation) => (
              <li key={violation}>{violation}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="grid-2">
        <label>
          {t("gas.detector")}
          <select value={detectorId} onChange={(event) => setDetectorId(event.target.value)}>
            {DETECTOR_CHOICES.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("gas.measuredBy")}
          <input value={measuredBy} onChange={(event) => setMeasuredBy(event.target.value)} required />
        </label>
      </div>
      <ErrorBanner error={submit.error} />
      {outcome?.status === "queued" && (
        <div className="banner banner--warn" role="status">
          {t("gas.queued")}
        </div>
      )}
      {outcome?.status === "sent" && (
        <div className={`banner ${outcome.result.result === "PASS" ? "banner--ok" : "banner--error"}`} role="status">
          <strong>
            {t("gas.serverResult")}: {outcome.result.result}
          </strong>
          {outcome.result.violations.length > 0 && <span>{outcome.result.violations.join(" · ")}</span>}
        </div>
      )}
      <button type="submit" className="button button--primary button--block" disabled={!preview.complete || submit.isPending || measuredBy.trim() === ""}>
        {t("gas.submit")}
      </button>
      {outcome && (
        <button type="button" className="button button--block" onClick={() => navigate(`/permits/${permitNo}`)}>
          {permitNo} →
        </button>
      )}
    </form>
  );
}
