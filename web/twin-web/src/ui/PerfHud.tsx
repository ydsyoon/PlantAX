import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useLive } from "../app/services";
import { perfStore } from "./perfStore";
import { tagLatencyMs } from "./uiLogic";

export function PerfHud() {
  const { t } = useTranslation();
  const sample = useSyncExternalStore(perfStore.subscribe, perfStore.getState, perfStore.getState);
  const snapshotTs = useLive((state) => state.snapshot?.ts);
  const receivedAt = useLive((state) => state.receivedAt);
  const latency = tagLatencyMs(snapshotTs, receivedAt);
  return (
    <aside className="perf-hud" aria-label="performance">
      <div>
        <span className="muted">{t("perf.fps")}</span> <strong className="num">{sample ? sample.fps.toFixed(0) : "—"}</strong>
      </div>
      <div>
        <span className="muted">{t("perf.latency")}</span>{" "}
        <strong className={`num ${latency !== null && latency > 1000 ? "bad" : ""}`}>{latency === null ? "—" : `${latency} ms`}</strong>
      </div>
      <div>
        <span className="muted">{t("perf.drawCalls")}</span> <strong className="num">{sample?.drawCalls ?? "—"}</strong>
      </div>
      <div>
        <span className="muted">{t("perf.mode")}</span> <strong>{sample?.frameloop ?? "—"}</strong>
      </div>
    </aside>
  );
}
