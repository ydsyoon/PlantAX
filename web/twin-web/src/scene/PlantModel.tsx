import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import type * as THREE from "three";
import { useServices } from "../app/services";
import { equipmentVisualState } from "../domain/visualState";
import type { Equipment } from "../domain/types";
import { useAnimationDemandSetter } from "./animationDemand";
import { applyVisualState, applyXray, bindPlant } from "./equipmentBindings";
import { buildPlant, findEquipmentId } from "./plantGeometry";

export const PLANT_MODEL_URL = "/models/cdu.glb";

export interface PlantModelProps {
  selectedId: string | null;
  onSelect: (equipmentId: string) => void;
  equipment: Equipment[] | undefined;
  xray: boolean;
  onSourceResolved?: (source: "gltf" | "procedural") => void;
}

interface BoundPlantProps extends PlantModelProps {
  root: THREE.Object3D;
}

export function BoundPlant({ root, selectedId, onSelect, equipment, xray }: BoundPlantProps) {
  const { liveStore } = useServices();
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const demand = useAnimationDemandSetter();
  const bindings = useMemo(() => bindPlant(root), [root]);
  const selectedRef = useRef(selectedId);
  const healthRef = useRef(new Map<string, Equipment>());
  const blinkRef = useRef(false);

  useEffect(() => {
    healthRef.current = new Map((equipment ?? []).map((item) => [item.id, item]));
  }, [equipment]);

  useEffect(() => {
    applyXray(bindings, xray);
    invalidate();
  }, [bindings, xray, invalidate]);

  useEffect(() => {
    selectedRef.current = selectedId;
    const apply = () => {
      const state = liveStore.getState();
      const now = Date.now();
      let anyBlink = false;
      for (const binding of bindings.equipment.values()) {
        const telemetryId = binding.id === "P-101B" ? null : binding.id;
        const visual = equipmentVisualState({
          equipmentId: binding.id,
          values: state.snapshot?.values ?? null,
          snapshotTs: state.receivedAt,
          now,
          health: healthRef.current.get(binding.id)?.health ?? null,
          anomaly: telemetryId ? state.anomalies[telemetryId] ?? null : null
        });
        anyBlink ||= visual.blink;
        applyVisualState(binding, visual, selectedRef.current === binding.id);
      }
      if (blinkRef.current !== anyBlink) {
        blinkRef.current = anyBlink;
        demand.set("equipment-blink", anyBlink);
      }
      invalidate();
    };
    apply();
    const unsubscribe = liveStore.subscribe(apply);
    const staleTimer = setInterval(apply, 2000);
    return () => {
      unsubscribe();
      clearInterval(staleTimer);
      demand.set("equipment-blink", false);
    };
  }, [bindings, liveStore, invalidate, demand, selectedId, equipment]);

  useFrame(({ clock }) => {
    if (!blinkRef.current) {
      return;
    }
    const phase = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * Math.PI * 2 * 1.5));
    for (const binding of bindings.equipment.values()) {
      if (binding.visual?.blink) {
        applyVisualState(binding, binding.visual, selectedRef.current === binding.id, phase);
      }
    }
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    const id = findEquipmentId(event.object);
    if (id) {
      event.stopPropagation();
      onSelect(id);
    }
  };
  const handleOver = (event: ThreeEvent<PointerEvent>) => {
    if (findEquipmentId(event.object)) {
      event.stopPropagation();
      gl.domElement.style.cursor = "pointer";
    }
  };
  const handleOut = () => {
    gl.domElement.style.cursor = "";
  };

  return <primitive object={root} onClick={handleClick} onPointerOver={handleOver} onPointerOut={handleOut} />;
}

function GltfPlant(props: PlantModelProps) {
  const gltf = useGLTF(PLANT_MODEL_URL, false, false);
  const { onSourceResolved } = props;
  useEffect(() => {
    onSourceResolved?.("gltf");
  }, [onSourceResolved]);
  return <BoundPlant root={gltf.scene} {...props} />;
}

export function ProceduralPlant(props: PlantModelProps) {
  const root = useMemo(() => buildPlant(), []);
  const { onSourceResolved } = props;
  useEffect(() => {
    onSourceResolved?.("procedural");
  }, [onSourceResolved]);
  return <BoundPlant root={root} {...props} />;
}

interface ModelBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

class ModelErrorBoundary extends Component<ModelBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function PlantModel(props: PlantModelProps) {
  const fallback = <ProceduralPlant {...props} />;
  return (
    <ModelErrorBoundary fallback={fallback}>
      <Suspense fallback={null}>
        <GltfPlant {...props} />
      </Suspense>
    </ModelErrorBoundary>
  );
}
