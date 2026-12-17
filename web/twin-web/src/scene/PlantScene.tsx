import { useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Grid, OrbitControls } from "@react-three/drei";
import type { Equipment, GasDetector } from "../domain/types";
import { AnimationDemandContext, createAnimationDemand, useAnimationDemand } from "./animationDemand";
import { CameraRig } from "./CameraRig";
import { HOME_CAMERA, HOME_TARGET, type ViewCommand } from "./sceneLogic";
import { GasDetectors } from "./GasDetectors";
import { HeaterFlame } from "./HeaterFlame";
import { HeatmapOverlay } from "./HeatmapOverlay";
import { PerfProbe, type PerfSample } from "./PerfProbe";
import { PlantModel } from "./PlantModel";
import { TagOverlays } from "./TagOverlays";
import type { Vec3 } from "./plantGeometry";

export interface PlantSceneProps {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  equipment: Equipment[] | undefined;
  detectors: GasDetector[] | undefined;
  showLabels: boolean;
  showHeatmap: boolean;
  xray: boolean;
  autoRotate?: boolean;
  viewCommand: ViewCommand | null;
  onPerfSample?: (sample: PerfSample) => void;
  onModelSource?: (source: "gltf" | "procedural") => void;
}

function DemandBridge({ children }: { children: ReactNode }) {
  const setFrameloop = useThree((state) => state.setFrameloop);
  const demand = useMemo(() => createAnimationDemand((animating) => setFrameloop(animating ? "always" : "demand")), [setFrameloop]);
  return <AnimationDemandContext.Provider value={demand}>{children}</AnimationDemandContext.Provider>;
}

function AutoRotateDemand({ active }: { active: boolean }) {
  useAnimationDemand("auto-rotate", active);
  return null;
}

function Ground() {
  return (
    <group name="ground">
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[140, 140]} />
        <meshStandardMaterial color="#1f252d" roughness={1} />
      </mesh>
      <Grid
        position={[0, 0.005, 0]}
        args={[140, 140]}
        cellSize={1}
        cellThickness={0.5}
        cellColor="#2c3440"
        sectionSize={5}
        sectionThickness={1}
        sectionColor="#3a4656"
        fadeDistance={130}
        fadeStrength={1.5}
        infiniteGrid={false}
      />
    </group>
  );
}

export function PlantScene(props: PlantSceneProps) {
  const { selectedId, onSelect, equipment, detectors, showLabels, showHeatmap, xray, autoRotate = false, viewCommand, onPerfSample, onModelSource } = props;
  const [initialCamera] = useState(() => ({ position: HOME_CAMERA, fov: 45, near: 0.5, far: 600 }));
  const detectorPositions = useMemo(() => {
    const positions: Record<string, Vec3> = {};
    for (const detector of detectors ?? []) {
      positions[detector.id] = [detector.x, 1.2, detector.z];
    }
    return positions;
  }, [detectors]);
  const select = (id: string) => onSelect(id);
  const overlayRef = useRef<HTMLDivElement>(null!);
  return (
    <div className="scene-root">
      <Canvas
        frameloop="demand"
        shadows="percentage"
        dpr={[1, 2]}
        camera={initialCamera}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onPointerMissed={() => onSelect(null)}
        aria-label="CDU-1 3D"
      >
        <DemandBridge>
          <color attach="background" args={["#0d1117"]} />
          <fog attach="fog" args={["#0d1117", 110, 260]} />
          <hemisphereLight args={["#dfe8f5", "#2a2f36", 0.9]} />
          <directionalLight
            castShadow
            position={[35, 55, 25]}
            intensity={2.4}
            shadow-mapSize={[2048, 2048]}
            shadow-camera-left={-40}
            shadow-camera-right={40}
            shadow-camera-top={40}
            shadow-camera-bottom={-40}
            shadow-camera-near={1}
            shadow-camera-far={150}
          />
          <Ground />
          <PlantModel selectedId={selectedId} onSelect={select} equipment={equipment} xray={xray} onSourceResolved={onModelSource} />
          <HeaterFlame />
          <GasDetectors detectors={detectors} selectedId={selectedId} onSelect={select} />
          {showLabels && <TagOverlays onSelect={select} detectors={detectors} portal={overlayRef} />}
          {showHeatmap && <HeatmapOverlay detectors={detectors} portal={overlayRef} />}
          <OrbitControls
            makeDefault
            target={HOME_TARGET}
            maxPolarAngle={Math.PI / 2.05}
            minDistance={4}
            maxDistance={180}
            autoRotate={autoRotate}
            autoRotateSpeed={2}
          />
          <AutoRotateDemand active={autoRotate} />
          <CameraRig command={viewCommand} detectorPositions={detectorPositions} />
          {onPerfSample && <PerfProbe onSample={onPerfSample} />}
        </DemandBridge>
      </Canvas>
      <div ref={overlayRef} className="html-overlay" />
    </div>
  );
}
