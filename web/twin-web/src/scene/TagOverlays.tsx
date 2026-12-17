import type { RefObject } from "react";
import { Html } from "@react-three/drei";
import { useTranslation } from "react-i18next";
import { useLive } from "../app/services";
import { formatTagValue, OVERLAY_TAGS, TAG_META_BY_NAME, type PlantEquipmentId } from "../domain/tags";
import { tagSeverity } from "../domain/visualState";
import type { GasDetector, GasKind } from "../domain/types";
import { detectorLevelFromReadings, detectorReadingsFromTags } from "../domain/gas";
import { PLANT_LAYOUT } from "./plantGeometry";

const tagLevel = (readings: Partial<Record<GasKind, number>>) => {
  const level = detectorLevelFromReadings(readings);
  return level === "SECOND" ? "CRITICAL" : level === "FIRST" ? "WARNING" : "NORMAL";
};

export interface TagOverlaysProps {
  onSelect: (id: string) => void;
  detectors: GasDetector[] | undefined;
  portal: RefObject<HTMLElement>;
}

export function TagOverlays({ onSelect, detectors, portal }: TagOverlaysProps) {
  const { t } = useTranslation();
  const snapshot = useLive((state) => state.snapshot);
  const values = snapshot?.values ?? {};
  return (
    <group name="tag-overlays">
      {(Object.keys(OVERLAY_TAGS) as PlantEquipmentId[])
        .filter((id) => OVERLAY_TAGS[id].length > 0)
        .map((id) => (
          <Html key={id} position={PLANT_LAYOUT[id].label} center portal={portal} zIndexRange={[20, 0]}>
            <button type="button" className="tag-card" onClick={() => onSelect(id)} aria-label={t("overlay.open", { id })}>
              <span className="tag-card__title">{id}</span>
              {OVERLAY_TAGS[id].map((tagName) => {
                const meta = TAG_META_BY_NAME.get(tagName);
                const severity = tagSeverity(tagName, values[tagName]);
                return (
                  <span key={tagName} className={`tag-card__row severity-${severity.toLowerCase()}`}>
                    <span className="tag-card__name">{tagName.split(".")[1]}</span>
                    <span className="tag-card__value">{formatTagValue(values[tagName], meta?.unit ?? "")}</span>
                  </span>
                );
              })}
            </button>
          </Html>
        ))}
      {(detectors ?? []).map((detector) => {
        const readings = detectorReadingsFromTags(detector.id, values);
        const level = tagLevel(readings);
        return (
          <Html key={detector.id} position={[detector.x + 1.2, 0.2, detector.z + 1.2]} center portal={portal} zIndexRange={[20, 0]}>
            <button type="button" className="tag-card tag-card--small" onClick={() => onSelect(detector.id)} aria-label={t("overlay.open", { id: detector.id })}>
              <span className={`tag-card__row severity-${level.toLowerCase()}`}>
                <span className="tag-card__title">{detector.id}</span>
                <span className="tag-card__value">
                  H2S {formatTagValue(readings.H2S, "ppm")} · LEL {formatTagValue(readings.LEL, "%")}
                </span>
              </span>
            </button>
          </Html>
        );
      })}
    </group>
  );
}
