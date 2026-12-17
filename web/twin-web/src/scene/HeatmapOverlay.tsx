import type { RefObject } from "react";
import { Html } from "@react-three/drei";
import { useLive } from "../app/services";
import { heatColor, heatOpacity } from "../domain/visualState";
import type { GasDetector } from "../domain/types";
import { heatmapZones } from "./sceneLogic";

export function HeatmapOverlay({ detectors, portal }: { detectors: GasDetector[] | undefined; portal: RefObject<HTMLElement> }) {
  const counts = useLive((state) => state.alarmCounts);
  const zones = heatmapZones(detectors);
  const maxCount = Math.max(1, ...zones.map((zone) => counts[zone.id] ?? 0));
  return (
    <group name="alarm-heatmap">
      {zones.map((zone) => {
        const count = counts[zone.id] ?? 0;
        return (
          <group key={zone.id} position={[zone.x, 0.06, zone.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
              <circleGeometry args={[zone.radius, 40]} />
              <meshBasicMaterial color={heatColor(count, maxCount)} transparent opacity={heatOpacity(count, maxCount)} depthWrite={false} toneMapped={false} />
            </mesh>
            <Html position={[0, 0.3, zone.radius * 0.75]} center portal={portal} zIndexRange={[10, 0]}>
              <span className="heat-badge" style={{ borderColor: heatColor(count, maxCount) }}>
                {zone.id} · {count}
              </span>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
