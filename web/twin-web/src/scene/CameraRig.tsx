import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type * as THREE from "three";
import { useAnimationDemand } from "./animationDemand";
import { PLANT_LAYOUT, type Vec3 } from "./plantGeometry";
import { CAMERA_TRANSITION_MS, focusPose, HOME_CAMERA, HOME_TARGET, interpolatePose, isNewViewCommand, type CameraPose, type ViewCommand } from "./sceneLogic";

interface OrbitLike {
  target: THREE.Vector3;
  update(): void;
}

interface Transition {
  from: CameraPose;
  to: CameraPose;
  startedAt: number;
}

export function CameraRig({ command, detectorPositions }: { command: ViewCommand | null; detectorPositions: Record<string, Vec3> }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as OrbitLike | null;
  const invalidate = useThree((state) => state.invalidate);
  const lastApplied = useRef<number | null>(null);
  const transition = useRef<Transition | null>(null);
  const [animating, setAnimating] = useState(false);
  useAnimationDemand("camera-transition", animating);

  useEffect(() => {
    if (!controls || !isNewViewCommand(command, lastApplied.current)) {
      return;
    }
    lastApplied.current = command.nonce;
    let to: CameraPose = { camera: HOME_CAMERA, target: HOME_TARGET };
    if (command.kind === "focus" && command.targetId) {
      const focus = PLANT_LAYOUT[command.targetId]?.focus ?? detectorPositions[command.targetId];
      if (focus) {
        to = focusPose(command.targetId, focus);
      }
    }
    const from: CameraPose = {
      camera: [camera.position.x, camera.position.y, camera.position.z],
      target: [controls.target.x, controls.target.y, controls.target.z]
    };
    transition.current = { from, to, startedAt: performance.now() };
    setAnimating(true);
    invalidate();
  }, [command, controls, camera, invalidate, detectorPositions]);

  useFrame(() => {
    const active = transition.current;
    if (!active || !controls) {
      return;
    }
    const progress = (performance.now() - active.startedAt) / CAMERA_TRANSITION_MS;
    const pose = interpolatePose(active.from, active.to, progress);
    camera.position.set(...pose.camera);
    controls.target.set(...pose.target);
    controls.update();
    if (progress >= 1) {
      transition.current = null;
      setAnimating(false);
    }
  });
  return null;
}
