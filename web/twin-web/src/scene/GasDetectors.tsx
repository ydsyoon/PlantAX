import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { useServices } from "../app/services";
import type { GasDetector } from "../domain/types";
import { DETECTOR_HEAD_Y, liveDetectorLevel } from "./sceneLogic";
import { detectorVisualState, pulseIntensity } from "../domain/visualState";
import { useAnimationDemandSetter } from "./animationDemand";

interface DetectorProps {
  detector: GasDetector;
  selected: boolean;
  onSelect: (id: string) => void;
}

function Detector({ detector, selected, onSelect }: DetectorProps) {
  const { liveStore } = useServices();
  const invalidate = useThree((state) => state.invalidate);
  const demand = useAnimationDemandSetter();
  const headMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3ecf8e", emissive: "#3ecf8e", emissiveIntensity: 0.35, roughness: 0.4 }), []);
  const ringMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: "#e5484d", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), []);
  const ringRef = useRef<THREE.Mesh>(null);
  const pulseRef = useRef(0);

  useEffect(() => {
    const apply = () => {
      const state = liveStore.getState();
      const alarmLevels = Object.values(state.gasAlarms)
        .filter((alarm) => alarm.detectorId === detector.id)
        .map((alarm) => alarm.level);
      const visual = detectorVisualState(liveDetectorLevel(detector, state.snapshot?.values, alarmLevels));
      headMaterial.color.set(visual.color);
      headMaterial.emissive.set(visual.color);
      ringMaterial.color.set(visual.color);
      pulseRef.current = visual.pulseHz;
      demand.set(`detector:${detector.id}`, visual.pulseHz > 0);
      if (visual.pulseHz === 0) {
        headMaterial.emissiveIntensity = 0.35;
        ringMaterial.opacity = 0;
      }
      invalidate();
    };
    apply();
    const unsubscribe = liveStore.subscribe(apply);
    return () => {
      unsubscribe();
      demand.set(`detector:${detector.id}`, false);
    };
  }, [detector, liveStore, headMaterial, ringMaterial, demand, invalidate]);

  useFrame(({ clock }) => {
    const pulseHz = pulseRef.current;
    if (pulseHz <= 0) {
      return;
    }
    headMaterial.emissiveIntensity = pulseIntensity(pulseHz, clock.elapsedTime) * 1.6;
    const cycle = (clock.elapsedTime * pulseHz) % 1;
    if (ringRef.current) {
      const scale = 1 + cycle * 6;
      ringRef.current.scale.set(scale, scale, scale);
    }
    ringMaterial.opacity = 0.55 * (1 - cycle);
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect(detector.id);
  };

  return (
    <group name={detector.id} position={[detector.x, 0, detector.z]} userData={{ equipmentId: detector.id }} onClick={handleClick}>
      <mesh position={[0, DETECTOR_HEAD_Y / 2, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, DETECTOR_HEAD_Y, 8]} />
        <meshStandardMaterial color="#4b535d" />
      </mesh>
      <mesh position={[0, DETECTOR_HEAD_Y, 0]} material={headMaterial} castShadow>
        <sphereGeometry args={[0.24, 20, 14]} />
      </mesh>
      {selected && (
        <mesh position={[0, DETECTOR_HEAD_Y, 0]}>
          <sphereGeometry args={[0.36, 20, 14]} />
          <meshBasicMaterial color="#4c8dff" wireframe />
        </mesh>
      )}
      <mesh ref={ringRef} position={[0, DETECTOR_HEAD_Y, 0]} material={ringMaterial}>
        <sphereGeometry args={[0.26, 20, 14]} />
      </mesh>
    </group>
  );
}

export interface GasDetectorsProps {
  detectors: GasDetector[] | undefined;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function GasDetectors({ detectors, selectedId, onSelect }: GasDetectorsProps) {
  return (
    <group name="gas-detectors">
      {(detectors ?? []).map((detector) => (
        <Detector key={detector.id} detector={detector} selected={selectedId === detector.id} onSelect={onSelect} />
      ))}
    </group>
  );
}
