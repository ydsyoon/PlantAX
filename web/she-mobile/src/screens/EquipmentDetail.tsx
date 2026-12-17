import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useServices } from "../app/services";
import { ErrorBanner, Section, StatusBadge } from "../components/common";
import { TERMINAL_STATUSES } from "../domain/types";

const CLOSED_WO = new Set(["COMPLETED", "EVALUATED", "REJECTED", "CANCELLED"]);

export function EquipmentDetail({ equipmentId, navigate }: { equipmentId: string; navigate: (path: string) => void }) {
  const { t } = useTranslation();
  const { api } = useServices();
  const equipment = useQuery({ queryKey: ["equipment", equipmentId], queryFn: () => api.equipment(equipmentId), retry: false });
  const workOrders = useQuery({ queryKey: ["work-orders"], queryFn: () => api.workOrders() });
  const permits = useQuery({ queryKey: ["permits"], queryFn: () => api.permits() });
  const openWos = (workOrders.data ?? []).filter((wo) => wo.equipmentId === equipmentId && !CLOSED_WO.has(wo.status));
  const openPermits = (permits.data ?? []).filter((permit) => permit.equipmentId === equipmentId && !TERMINAL_STATUSES.includes(permit.status));
  const item = equipment.data;
  const health = item?.health;

  return (
    <div className="screen">
      <p className="eyebrow">{t("equipment.title")}</p>
      <h1 className="screen__title">
        {equipmentId} <span className="muted">{item?.name}</span>
      </h1>
      {equipment.isPending && <p className="muted">{t("app.loading")}</p>}
      <ErrorBanner error={equipment.error} />
      {item && (
        <dl className="facts card">
          <dt>{t("equipment.status")}</dt>
          <dd>{item.status}</dd>
          <dt>{t("equipment.class")}</dt>
          <dd>{item.iso14224Class}</dd>
          <dt>{t("equipment.criticality")}</dt>
          <dd>{item.criticality}</dd>
          <dt>{t("equipment.health")}</dt>
          <dd>{health ? <span className={`sev sev--${health.severity.toLowerCase()}`}>{health.severity}</span> : "—"}</dd>
          <dt>{t("equipment.score")}</dt>
          <dd className="num">{health ? health.score.toFixed(2) : "—"}</dd>
          <dt>{t("equipment.rul")}</dt>
          <dd className="num">{health?.rulHours != null ? t("equipment.rulValue", { hours: health.rulHours.toFixed(1) }) : "—"}</dd>
        </dl>
      )}
      <Section title={t("equipment.workOrders")}>
        {openWos.length === 0 ? (
          <p className="muted">{t("permits.none")}</p>
        ) : (
          <ul className="rows">
            {openWos.map((wo) => (
              <li key={wo.woNo} className="row">
                <strong>{wo.woNo}</strong>
                <span>{wo.title}</span>
                <span className="muted small">
                  {wo.type} · {wo.priority} · {wo.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={t("equipment.permits")}>
        {openPermits.length === 0 ? (
          <p className="muted">{t("permits.none")}</p>
        ) : (
          <ul className="rows">
            {openPermits.map((permit) => (
              <li key={permit.permitNo}>
                <button type="button" className="row row--button" onClick={() => navigate(`/permits/${permit.permitNo}`)}>
                  <strong>{permit.permitNo}</strong>
                  <StatusBadge status={permit.status} />
                  <span>{permit.description}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <button type="button" className="button button--primary button--block" onClick={() => navigate(`/new/${equipmentId}`)}>
        {t("equipment.requestPermit")}
      </button>
    </div>
  );
}
