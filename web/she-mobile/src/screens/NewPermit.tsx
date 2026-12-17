import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useServices } from "../app/services";
import { ErrorBanner } from "../components/common";
import type { Permit, WorkType } from "../domain/types";
import { EQUIPMENT_CHOICES, toLocalInput } from "./formLogic";

const WORK_TYPES: WorkType[] = ["HOT", "COLD", "CONFINED", "ELECTRICAL"];

export function NewPermit({ initialEquipment, navigate }: { initialEquipment?: string; navigate: (path: string) => void }) {
  const { t } = useTranslation();
  const { api } = useServices();
  const queryClient = useQueryClient();
  const [now] = useState(() => Date.now());
  const [equipmentId, setEquipmentId] = useState(initialEquipment ?? "P-101");
  const [workType, setWorkType] = useState<WorkType>("COLD");
  const [description, setDescription] = useState("");
  const [plannedStart, setPlannedStart] = useState(() => toLocalInput(now + 30 * 60_000));
  const [plannedEnd, setPlannedEnd] = useState(() => toLocalInput(now + 4 * 3_600_000));
  const [workOrderNo, setWorkOrderNo] = useState("");
  const [created, setCreated] = useState<Permit | null>(null);
  const periodInvalid = new Date(plannedEnd).getTime() <= new Date(plannedStart).getTime();

  const create = useMutation({
    mutationFn: () =>
      api.createPermit({
        equipmentId,
        workType,
        description: description.trim(),
        plannedStart: new Date(plannedStart).toISOString(),
        plannedEnd: new Date(plannedEnd).toISOString(),
        workOrderNo: workOrderNo.trim() || undefined
      }),
    onSuccess: async (permit) => {
      setCreated(permit);
      await queryClient.invalidateQueries({ queryKey: ["permits"] });
    }
  });

  if (created) {
    return (
      <div className="screen">
        <div className="banner banner--ok" role="status">
          {t("newPermit.created", { permitNo: created.permitNo })}
        </div>
        {created.simopsConflicts.length > 0 && (
          <div className="banner banner--warn" role="note">
            {t("newPermit.simopsWarning", { list: created.simopsConflicts.map((conflict) => conflict.permitNo).join(", ") })}
          </div>
        )}
        <button type="button" className="button button--primary button--block" onClick={() => navigate(`/permits/${created.permitNo}`)}>
          {created.permitNo} →
        </button>
      </div>
    );
  }

  return (
    <form
      className="screen form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!periodInvalid) {
          create.mutate();
        }
      }}
    >
      <h1 className="screen__title">{t("newPermit.title")}</h1>
      <label>
        {t("newPermit.equipment")}
        <select value={equipmentId} onChange={(event) => setEquipmentId(event.target.value)}>
          {EQUIPMENT_CHOICES.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="radio-group">
        <legend>{t("newPermit.workType")}</legend>
        {WORK_TYPES.map((type) => (
          <label key={type} className={workType === type ? "radio radio--checked" : "radio"}>
            <input type="radio" name="workType" value={type} checked={workType === type} onChange={() => setWorkType(type)} />
            {t(`workType.${type}`)}
          </label>
        ))}
      </fieldset>
      <label>
        {t("newPermit.description")}
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} required rows={3} />
      </label>
      <div className="grid-2 grid-2--stack">
        <label>
          {t("newPermit.plannedStart")}
          <input type="datetime-local" value={plannedStart} onChange={(event) => setPlannedStart(event.target.value)} required />
        </label>
        <label>
          {t("newPermit.plannedEnd")}
          <input type="datetime-local" value={plannedEnd} onChange={(event) => setPlannedEnd(event.target.value)} required aria-invalid={periodInvalid} />
        </label>
      </div>
      {periodInvalid && <p className="field-error">{t("newPermit.invalidPeriod")}</p>}
      <label>
        {t("newPermit.workOrderNo")}
        <input value={workOrderNo} onChange={(event) => setWorkOrderNo(event.target.value)} placeholder="WO-2026-0007" />
      </label>
      <ErrorBanner error={create.error} />
      <button type="submit" className="button button--primary button--block" disabled={create.isPending || periodInvalid || description.trim() === ""}>
        {t("newPermit.submit")}
      </button>
    </form>
  );
}
