import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSubmitOrQueue } from "../app/hooks";
import { useCurrentUser, useServices } from "../app/services";
import { lotoPath } from "../api/sheApi";
import { ErrorBanner } from "../components/common";
import type { LotoRequest, Permit } from "../domain/types";
import type { SubmitOutcome } from "../offline/outbox";
import { ISOLATION_TYPES, lotoDraftValid, type LotoDraftPoint } from "./formLogic";

export function LotoForm({ permitNo, navigate }: { permitNo: string; navigate: (path: string) => void }) {
  const { t } = useTranslation();
  const { api } = useServices();
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const submitOrQueue = useSubmitOrQueue();
  const [nextKey, setNextKey] = useState(2);
  const [points, setPoints] = useState<LotoDraftPoint[]>([{ key: 1, tag: "", isolationType: "VALVE", lockNo: "" }]);
  const [verifiedBy, setVerifiedBy] = useState(user.username);
  const [outcome, setOutcome] = useState<SubmitOutcome<Permit> | null>(null);

  const update = (key: number, patch: Partial<LotoDraftPoint>) => setPoints((current) => current.map((point) => (point.key === key ? { ...point, ...patch } : point)));
  const submit = useMutation({
    mutationFn: () => {
      const body: LotoRequest = {
        points: points.map(({ tag, isolationType, lockNo }) => ({ tag: tag.trim(), isolationType, lockNo: lockNo.trim() })),
        verifiedBy: verifiedBy.trim()
      };
      return submitOrQueue({ kind: "LOTO", permitNo, path: lotoPath(permitNo), body }, () => api.submitLoto(permitNo, body));
    },
    onSuccess: async (result) => {
      setOutcome(result);
      await queryClient.invalidateQueries({ queryKey: ["permit", permitNo] });
      if (result.status === "sent") {
        navigate(`/permits/${permitNo}`);
      }
    }
  });

  return (
    <form
      className="screen form"
      onSubmit={(event) => {
        event.preventDefault();
        submit.mutate();
      }}
    >
      <p className="eyebrow">{permitNo}</p>
      <h1 className="screen__title">{t("loto.title")}</h1>
      {points.map((point, index) => (
        <fieldset key={point.key} className="card loto-point">
          <legend>#{index + 1}</legend>
          <label>
            {t("loto.tag")}
            <input value={point.tag} onChange={(event) => update(point.key, { tag: event.target.value })} placeholder="P-101-MV-01" required />
          </label>
          <div className="grid-2">
            <label>
              {t("loto.isolationType")}
              <select value={point.isolationType} onChange={(event) => update(point.key, { isolationType: event.target.value as LotoDraftPoint["isolationType"] })}>
                {ISOLATION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`loto.types.${type}`)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("loto.lockNo")}
              <input value={point.lockNo} onChange={(event) => update(point.key, { lockNo: event.target.value })} placeholder="L-101" required />
            </label>
          </div>
          {points.length > 1 && (
            <button type="button" className="button button--ghost" onClick={() => setPoints((current) => current.filter((candidate) => candidate.key !== point.key))}>
              {t("loto.removePoint")}
            </button>
          )}
        </fieldset>
      ))}
      <button
        type="button"
        className="button button--block"
        onClick={() => {
          setPoints((current) => [...current, { key: nextKey, tag: "", isolationType: "VALVE", lockNo: "" }]);
          setNextKey((value) => value + 1);
        }}
      >
        + {t("loto.addPoint")}
      </button>
      <label>
        {t("loto.verifiedBy")}
        <input value={verifiedBy} onChange={(event) => setVerifiedBy(event.target.value)} required />
      </label>
      <ErrorBanner error={submit.error} />
      {outcome?.status === "queued" && (
        <div className="banner banner--warn" role="status">
          {t("loto.queued")}
        </div>
      )}
      <button type="submit" className="button button--primary button--block" disabled={!lotoDraftValid(points, verifiedBy) || submit.isPending}>
        {t("loto.submit")}
      </button>
    </form>
  );
}
