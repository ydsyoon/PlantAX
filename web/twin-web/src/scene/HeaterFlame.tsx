import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useServices } from "../app/services";
import { flameIntensity } from "../domain/visualState";
import { HEATER_BURNERS, HEATER_FIREBOX_CENTER } from "./plantGeometry";

const FLAME_HEIGHT = 1.8;

export function HeaterFlame() {
  const { liveStore } = useServices();
  const invalidate = useThree((state) => state.invalidate);
  const flameRefs = useRef<Array<THREE.Mesh | null>>([]);
  const lightRef = useRef<THREE.PointLight>(null);
  const intensityRef = useRef(0);
  const geometry = useMemo(() => new THREE.ConeGeometry(0.3, FLAME_HEIGHT, 14, 1, true).translate(0, FLAME_HEIGHT / 2, 0), []);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#ff8a1f",
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false
      }),
    []
  );

  useEffect(() => {
    const apply = () => {
      const intensity = flameIntensity(liveStore.getState().snapshot?.values["H-101.FUEL_FLOW"]);
      if (Math.abs(intensity - intensityRef.current) < 0.002) {
        return;
      }
      intensityRef.current = intensity;
      for (const flame of flameRefs.current) {
        if (flame) {
          flame.visible = intensity > 0;
          flame.scale.set(0.7 + 0.5 * intensity, 0.4 + 1.4 * intensity, 0.7 + 0.5 * intensity);
        }
      }
      material.opacity = 0.35 + 0.55 * intensity;
      material.color.setHSL(0.07 + 0.04 * (1 - intensity), 1, 0.55);
      if (lightRef.current) {
        lightRef.current.intensity = 60 * intensity;
      }
      invalidate();
    };
    apply();
    return liveStore.subscribe(apply);
  }, [liveStore, material, invalidate]);

  useFrame(({ clock }) => {
    const flicker = 1 + 0.06 * Math.sin(clock.elapsedTime * 17) + 0.04 * Math.sin(clock.elapsedTime * 29);
    for (const flame of flameRefs.current) {
      if (flame) {
        flame.scale.y = (0.4 + 1.4 * intensityRef.current) * flicker;
      }
    }
  });

  return (
    <group name="heater-flames">
      {HEATER_BURNERS.map((position, index) => (
        <mesh
          key={position.join(",")}
          ref={(mesh) => {
            flameRefs.current[index] = mesh;
          }}
          position={[position[0], position[1] + 0.2, position[2]]}
          geometry={geometry}
          material={material}
          renderOrder={2}
        />
      ))}
      <pointLight ref={lightRef} position={HEATER_FIREBOX_CENTER} color="#ff7a1a" distance={14} decay={1.6} intensity={0} />
    </group>
  );
}
