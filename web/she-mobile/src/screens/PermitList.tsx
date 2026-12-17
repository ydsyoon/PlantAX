import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useCurrentUser, useServices } from "../app/services";
import { ErrorBanner, StatusBadge } from "../components/common";
import { formatDateTime } from "../components/errorText";
import { filterPermits, type PermitFilter } from "../domain/permitFilter";

export function PermitList({ onOpen }: { onOpen: (permitNo: string) => void }) {
  const { t, i18n } = useTranslation();
  const { api } = useServices();
  const user = useCurrentUser();
  const [filter, setFilter] = useState<PermitFilter>("open");
  const permits = useQuery({ queryKey: ["permits"], queryFn: () => api.permits(), refetchInterval: 15_000 });
  const visible = filterPermits(permits.data ?? [], filter, user.roles);

  return (
    <div className="screen">
      <h1 className="screen__title">{t("permits.title")}</h1>
      <div className="segmented" role="tablist" aria-label={t("permits.title")}>
        {(["open", "mine", "all"] as const).map((value) => (
          <button key={value} type="button" role="tab" aria-selected={filter === value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>
            {t(`permits.filter${value === "open" ? "Open" : value === "mine" ? "Mine" : "All"}`)}
          </button>
        ))}
      </div>
      {permits.isPending && <p className="muted">{t("app.loading")}</p>}
      <ErrorBanner error={permits.error} />
      {permits.isSuccess && visible.length === 0 && <p className="muted empty">{t("permits.empty")}</p>}
      <ul className="permit-list">
        {visible.map((permit) => (
          <li key={permit.permitNo}>
            <button type="button" className="permit-item" onClick={() => onOpen(permit.permitNo)}>
              <span className="permit-item__top">
                <strong>{permit.permitNo}</strong>
                <StatusBadge status={permit.status} />
              </span>
              <span className="permit-item__desc">{permit.description}</span>
              <span className="permit-item__meta">
                <span className={`chip chip--${permit.workType.toLowerCase()}`}>{t(`workType.${permit.workType}`)}</span>
                <span>{permit.equipmentId}</span>
                <span>{formatDateTime(permit.plannedStart, i18n.language)}</span>
                {permit.simopsConflicts.length > 0 && <span className="chip chip--warn">SIMOPS</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
