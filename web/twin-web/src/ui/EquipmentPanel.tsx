import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useLive, useServices } from "../app/services";
import { openPermitsFor, openWorkOrdersFor } from "../api/twinApi";
import { detectorLevelFromReadings, detectorReadingsFromTags } from "../domain/gas";
import { formatTagValue, tagsForEquipment } from "../domain/tags";
import { equipmentVisualState, tagSeverity } from "../domain/visualState";
import type { Equipment, GasDetector } from "../domain/types";
import { consoleLinkFor } from "./uiLogic";

export interface EquipmentPanelProps {
  equipmentId: string;
  equipment: Equipment[] | undefined;
  detectors: GasDetector[] | undefined;
  onClose: () => void;
}

function SeverityBadge({ severity }: { severity: string }) {
  const { t } = useTranslation();
  return <span className={`badge severity-${severity.toLowerCase()}`}>{t(`severity.${severity}`, { defaultValue: severity })}</span>;
}

function LiveTagTable({ equipmentId }: { equipmentId: string }) {
  const { t } = useTranslation();
  const snapshot = useLive((state) => state.snapshot);
  const tags = tagsForEquipment(equipmentId);
  if (tags.length === 0) {
    return <p className="muted">{t("panel.standby")}</p>;
  }
  return (
    <table className="tag-table">
      <thead>
        <tr>
          <th scope="col">Tag</th>
          <th scope="col">{t("panel.liveTags")}</th>
          <th scope="col">{t("panel.range")}</th>
        </tr>
      </thead>
      <tbody>
        {tags.map((meta) => {
          const value = snapshot?.values[meta.name];
          const severity = tagSeverity(meta.name, value);
          return (
            <tr key={meta.name} className={`severity-${severity.toLowerCase()}`}>
              <th scope="row" title={meta.description}>
                {meta.name.split(".")[1]}
              </th>
              <td className="num">{formatTagValue(value, meta.unit)}</td>
              <td className="num muted">
                {meta.lo}–{meta.hi}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function DetectorDetails({ detector }: { detector: GasDetector }) {
  const { t } = useTranslation();
  const snapshot = useLive((state) => state.snapshot);
  const readings = snapshot ? detectorReadingsFromTags(detector.id, snapshot.values) : detector.readings;
  const level = detectorLevelFromReadings(readings);
  return (
    <section aria-labelledby="detector-readings">
      <dl className="facts">
        <dt>{t("panel.location")}</dt>
        <dd>{detector.location}</dd>
        <dt>{t("panel.status")}</dt>
        <dd>
          <span className={`badge gas-${level.toLowerCase()}`}>{t(`gasLevel.${level}`)}</span>
        </dd>
      </dl>
      <h3 id="detector-readings">{t("panel.readings")}</h3>
      <table className="tag-table">
        <tbody>
          <tr>
            <th scope="row">H2S</th>
            <td className="num">{formatTagValue(readings.H2S, "ppm")}</td>
          </tr>
          <tr>
            <th scope="row">LEL</th>
            <td className="num">{formatTagValue(readings.LEL, "%LEL")}</td>
          </tr>
          <tr>
            <th scope="row">O2</th>
            <td className="num">{formatTagValue(readings.O2, "%")}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

export function EquipmentPanel({ equipmentId, equipment, detectors, onClose }: EquipmentPanelProps) {
  const { t } = useTranslation();
  const { api, config } = useServices();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const snapshot = useLive((state) => state.snapshot);
  const receivedAt = useLive((state) => state.receivedAt);
  const anomaly = useLive((state) => state.anomalies[equipmentId] ?? null);
  const workOrders = useQuery({ queryKey: ["work-orders"], queryFn: api.workOrders, refetchInterval: 15_000 });
  const permits = useQuery({ queryKey: ["permits"], queryFn: api.permits, refetchInterval: 15_000 });
  const item = equipment?.find((candidate) => candidate.id === equipmentId);
  const detector = detectors?.find((candidate) => candidate.id === equipmentId);

  useEffect(() => {
    headingRef.current?.focus();
  }, [equipmentId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const visual = equipmentVisualState({
    equipmentId,
    values: snapshot?.values ?? null,
    snapshotTs: receivedAt,
    now: receivedAt ?? 0,
    health: item?.health ?? null,
    anomaly
  });
  const openWos = openWorkOrdersFor(equipmentId, workOrders.data ?? []);
  const openPtws = openPermitsFor(equipmentId, permits.data ?? []);
  const health = item?.health;
  const rulHours = anomaly?.rulHours ?? health?.rulHours ?? null;

  return (
    <aside className="side-panel" role="dialog" aria-modal="false" aria-labelledby="equipment-panel-title">
      <header className="side-panel__header">
        <div>
          <p className="eyebrow">{t("panel.details")}</p>
          <h2 id="equipment-panel-title" ref={headingRef} tabIndex={-1}>
            {equipmentId} <span className="muted">{item?.name ?? detector?.location ?? ""}</span>
          </h2>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t("panel.close")}>
          ×
        </button>
      </header>

      {detector ? (
        <DetectorDetails detector={detector} />
      ) : (
        <>
          <dl className="facts">
            <dt>{t("panel.status")}</dt>
            <dd>
              {item?.status ?? "—"} <SeverityBadge severity={visual.severity} />
            </dd>
            <dt>{t("panel.class")}</dt>
            <dd>{item?.iso14224Class ?? "—"}</dd>
            <dt>{t("panel.criticality")}</dt>
            <dd>{item?.criticality ?? "—"}</dd>
            <dt>{t("panel.healthScore")}</dt>
            <dd className="num">{(anomaly?.score ?? health?.score)?.toFixed(2) ?? "—"}</dd>
            <dt>{t("panel.rul")}</dt>
            <dd className="num">{rulHours === null ? t("panel.noRul") : t("panel.rulValue", { hours: rulHours.toFixed(1) })}</dd>
          </dl>

          {anomaly && anomaly.contributions.length > 0 && (
            <section aria-labelledby="anomaly-title">
              <h3 id="anomaly-title">
                {t("panel.anomaly")} <SeverityBadge severity={anomaly.severity} />
              </h3>
              <ul className="bars">
                {anomaly.contributions.map((contribution) => (
                  <li key={contribution.tag}>
                    <span>{contribution.tag}</span>
                    <span className="bar" aria-hidden="true">
                      <span style={{ width: `${Math.round(contribution.value * 100)}%` }} />
                    </span>
                    <span className="num">{Math.round(contribution.value * 100)}%</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="live-tags-title">
            <h3 id="live-tags-title">{t("panel.liveTags")}</h3>
            <LiveTagTable equipmentId={equipmentId} />
          </section>
        </>
      )}

      <section aria-labelledby="wo-title">
        <h3 id="wo-title">{t("panel.workOrders")}</h3>
        {workOrders.isError ? (
          <p className="error">{t("panel.loadError")}</p>
        ) : openWos.length === 0 ? (
          <p className="muted">{t("panel.none")}</p>
        ) : (
          <ul className="list">
            {openWos.map((wo) => (
              <li key={wo.woNo}>
                <strong>{wo.woNo}</strong> <span className="chip">{wo.type}</span> <span className="chip">{wo.priority}</span> <span className="chip chip--status">{wo.status}</span>
                <div>{wo.title}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ptw-title">
        <h3 id="ptw-title">{t("panel.permits")}</h3>
        {permits.isError ? (
          <p className="error">{t("panel.loadError")}</p>
        ) : openPtws.length === 0 ? (
          <p className="muted">{t("panel.none")}</p>
        ) : (
          <ul className="list">
            {openPtws.map((permit) => (
              <li key={permit.permitNo}>
                <strong>{permit.permitNo}</strong> <span className="chip">{permit.workType}</span> <span className="chip chip--status">{permit.status}</span>
                <div>{permit.description}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <a className="button button--primary" href={consoleLinkFor(config.links.console, equipmentId)} target="_blank" rel="noreferrer">
        {t("panel.openConsole")} ↗
      </a>
    </aside>
  );
}
