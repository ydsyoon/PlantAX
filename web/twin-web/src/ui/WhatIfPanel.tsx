import { useId, useState } from "react";
import { useDebouncedValue } from "./uiLogic";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useLive, useServices } from "../app/services";
import { buildWhatIfRequest, clampO2, WHAT_IF_O2_MAX, WHAT_IF_O2_MIN } from "../api/twinApi";
import { hasAnyRole } from "../auth/auth";
import { checkConstraints } from "../domain/heaterModel";
import type { EnergyPoint } from "../domain/types";
import { PumpDegradationView } from "./PumpDegradationView";

function PointRow({ label, unit, current, predicted, digits, lowerIsBetter }: { label: string; unit: string; current?: number; predicted?: number; digits: number; lowerIsBetter: boolean }) {
  const delta = current !== undefined && predicted !== undefined ? predicted - current : 0;
  const improved = lowerIsBetter ? delta < 0 : delta > 0;
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className="num">{current?.toFixed(digits) ?? "—"}</td>
      <td className={`num ${Math.abs(delta) < 10 ** -digits ? "" : improved ? "good" : "bad"}`}>
        {predicted?.toFixed(digits) ?? "—"} <span className="muted">{unit}</span>
      </td>
    </tr>
  );
}

export function WhatIfPanel() {
  const { t, i18n } = useTranslation();
  const { api, session } = useServices();
  const queryClient = useQueryClient();
  const sliderId = useId();
  const values = useLive((state) => state.snapshot?.values ?? null);
  const hasSnapshot = values !== null;
  const [o2, setO2] = useState<number | null>(null);
  const [appliedValue, setAppliedValue] = useState<number | null>(null);
  const liveO2 = values?.["H-101.O2"];
  const effectiveO2 = o2 ?? (liveO2 !== undefined ? clampO2(liveO2) : 4.0);
  const debouncedO2 = useDebouncedValue(effectiveO2, 250);
  const feedBucket = Math.round((values?.["C-101.FEED_FLOW"] ?? 450) / 5) * 5;

  const whatIf = useQuery({
    queryKey: ["energy-what-if", debouncedO2, feedBucket],
    queryFn: () => api.optimizeEnergy(buildWhatIfRequest(debouncedO2, values)),
    enabled: hasSnapshot,
    placeholderData: keepPreviousData,
    staleTime: 10_000
  });

  const canApply = hasAnyRole(session.user, "OPERATOR", "ADMIN");
  const apply = useMutation({
    mutationFn: (value: number) => api.applyO2Setpoint(value),
    onSuccess: (_state, value) => {
      setAppliedValue(value);
      void queryClient.invalidateQueries({ queryKey: ["sim-state"] });
    }
  });

  const result = whatIf.data;
  const predicted: EnergyPoint | undefined = result?.recommended;
  const constraints = result && predicted ? checkConstraints(predicted, result.constraints) : null;
  const number = (value: number, digits = 0) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);

  return (
    <section className="what-if" aria-labelledby="what-if-title">
      <h2 id="what-if-title">{t("whatIf.title")}</h2>
      <label htmlFor={sliderId} className="slider-label">
        <span>{t("whatIf.o2")}</span>
        <output htmlFor={sliderId} className="num strong">
          {effectiveO2.toFixed(1)} %
        </output>
      </label>
      <input
        id={sliderId}
        type="range"
        min={WHAT_IF_O2_MIN}
        max={WHAT_IF_O2_MAX}
        step={0.1}
        value={effectiveO2}
        onChange={(event) => setO2(clampO2(Number(event.target.value)))}
        aria-valuetext={`${effectiveO2.toFixed(1)} %`}
      />
      {whatIf.isError && <p className="error">{t("whatIf.error", { message: (whatIf.error as Error).message })}</p>}
      {result && (
        <>
          <table className="compare-table">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">{t("whatIf.current")}</th>
                <th scope="col">{t("whatIf.predicted")}</th>
              </tr>
            </thead>
            <tbody>
              <PointRow label="O2" unit="%" current={result.current.o2} predicted={predicted?.o2} digits={1} lowerIsBetter />
              <PointRow label={t("whatIf.fuel")} unit="t/h" current={result.current.fuelTph} predicted={predicted?.fuelTph} digits={2} lowerIsBetter />
              <PointRow label={t("whatIf.efficiency")} unit="%" current={result.current.efficiencyPct} predicted={predicted?.efficiencyPct} digits={1} lowerIsBetter={false} />
              <PointRow label={t("whatIf.co")} unit="ppm" current={result.current.coPpm} predicted={predicted?.coPpm} digits={0} lowerIsBetter />
              <PointRow label={t("whatIf.flue")} unit="°C" current={result.current.flueTemp} predicted={predicted?.flueTemp} digits={0} lowerIsBetter />
            </tbody>
          </table>
          <div className="savings" aria-label={t("whatIf.savings")}>
            <div>
              <span className="muted">{t("whatIf.fuelPct")}</span>
              <strong className="num">{number(result.savings.fuelPct, 1)}%</strong>
            </div>
            <div>
              <span className="muted">{t("whatIf.fuelTpd")}</span>
              <strong className="num">{number(result.savings.fuelTpd, 1)}</strong>
            </div>
            <div>
              <span className="muted">{t("whatIf.krwPerDay")}</span>
              <strong className="num">₩{number(result.savings.krwPerDay)}</strong>
            </div>
            <div>
              <span className="muted">{t("whatIf.co2Tpd")}</span>
              <strong className="num">{number(result.savings.co2Tpd, 1)}</strong>
            </div>
          </div>
          {constraints && (
            <p className={constraints.feasible ? "note good" : "note bad"} role="status">
              {constraints.feasible && t("whatIf.feasible")}
              {constraints.coExceeded && t("whatIf.coExceeded", { value: predicted?.coPpm.toFixed(0), max: result.constraints.coMaxPpm })}
              {constraints.coExceeded && constraints.o2BelowMin && " · "}
              {constraints.o2BelowMin && t("whatIf.o2BelowMin", { min: result.constraints.o2Min })}
            </p>
          )}
          <p className="muted small">{t("whatIf.model", { version: result.modelVersion })}</p>
        </>
      )}
      <div className="actions">
        <button
          type="button"
          className="button button--primary"
          disabled={!canApply || apply.isPending || !constraints?.feasible}
          title={canApply ? undefined : t("whatIf.applyForbidden")}
          onClick={() => apply.mutate(effectiveO2)}
        >
          {apply.isPending ? t("whatIf.applying") : t("whatIf.apply")}
        </button>
        {!canApply && <span className="muted small">{t("whatIf.applyForbidden")}</span>}
        {apply.isSuccess && appliedValue !== null && (
          <span className="good small" role="status">
            {t("whatIf.applied", { value: appliedValue.toFixed(1) })}
          </span>
        )}
        {apply.isError && <span className="error small">{(apply.error as Error).message}</span>}
      </div>
      <PumpDegradationView />
    </section>
  );
}
