import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useLive, useServices } from "../app/services";
import { pumpDegradationShape, pumpVibrationAt } from "../domain/heaterModel";
import { VIB_FAILURE_MM_S } from "../domain/tags";

import { CURVE_HEIGHT, CURVE_WIDTH, degradationCurvePath, WARNING_PROGRESS } from "./uiLogic";

export function PumpDegradationView() {
  const { t } = useTranslation();
  const { api } = useServices();
  const simState = useQuery({ queryKey: ["sim-state"], queryFn: api.simState, refetchInterval: 3000 });
  const vibration = useLive((state) => state.snapshot?.values["P-101.VIB"]);
  const anomaly = useLive((state) => state.anomalies["P-101"] ?? null);
  const scenario = simState.data?.scenarios.pumpDegradation;
  const progress = scenario?.progress ?? 0;
  const vibrationRatio = Math.min(1, (vibration ?? 0) / VIB_FAILURE_MM_S);
  const markerX = progress * CURVE_WIDTH;
  const markerY = CURVE_HEIGHT - pumpDegradationShape(progress) * CURVE_HEIGHT;

  return (
    <section className="pump-view" aria-labelledby="pump-view-title">
      <h3 id="pump-view-title">{t("pump.title")}</h3>
      {!scenario?.active && <p className="muted small">{t("pump.inactive")}</p>}
      <div className="meter">
        <div className="meter__label">
          <span>{t("pump.progress")}</span>
          <span className="num">{(progress * 100).toFixed(1)}%</span>
        </div>
        <div className="meter__track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label={t("pump.progress")}>
          <span className={progress >= WARNING_PROGRESS ? "meter__fill bad" : "meter__fill"} style={{ width: `${progress * 100}%` }} />
          <span className="meter__marker" style={{ left: `${WARNING_PROGRESS * 100}%` }} title={t("pump.warningMarker")} />
        </div>
      </div>
      <div className="meter">
        <div className="meter__label">
          <span>{t("pump.vibration")}</span>
          <span className="num">
            {vibration?.toFixed(2) ?? "—"} / {VIB_FAILURE_MM_S} mm/s
          </span>
        </div>
        <div className="meter__track" role="meter" aria-valuemin={0} aria-valuemax={VIB_FAILURE_MM_S} aria-valuenow={vibration ?? 0} aria-label={t("pump.vibration")}>
          <span className={vibrationRatio > pumpVibrationAt(WARNING_PROGRESS) / VIB_FAILURE_MM_S ? "meter__fill bad" : "meter__fill"} style={{ width: `${vibrationRatio * 100}%` }} />
        </div>
      </div>
      <svg className="curve" viewBox={`-4 -4 ${CURVE_WIDTH + 8} ${CURVE_HEIGHT + 8}`} role="img" aria-label={t("pump.curve")}>
        <path d={degradationCurvePath()} fill="none" stroke="currentColor" strokeWidth={1.5} opacity={0.6} />
        <line x1={WARNING_PROGRESS * CURVE_WIDTH} x2={WARNING_PROGRESS * CURVE_WIDTH} y1={0} y2={CURVE_HEIGHT} className="curve__warning" />
        <circle cx={markerX} cy={markerY} r={4} className="curve__marker" />
      </svg>
      <p className="small">
        <span className="muted">{t("pump.rul")}: </span>
        <strong className="num">{anomaly?.rulHours !== undefined && anomaly?.rulHours !== null ? t("panel.rulValue", { hours: anomaly.rulHours.toFixed(1) }) : "—"}</strong>
        <span className="muted"> · {t("pump.failure", { value: VIB_FAILURE_MM_S })}</span>
      </p>
    </section>
  );
}
