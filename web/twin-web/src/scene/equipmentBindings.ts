import * as THREE from "three";
import { STATEFUL_FLAG, XRAY_FLAG } from "./plantGeometry";
import type { EquipmentVisualState } from "../domain/visualState";

export interface StatefulMaterial {
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
}

export interface EquipmentBinding {
  id: string;
  object: THREE.Object3D;
  materials: StatefulMaterial[];
  visual: EquipmentVisualState | null;
}

export interface PlantBindings {
  equipment: Map<string, EquipmentBinding>;
  xrayMeshes: THREE.Mesh[];
}

function owningEquipment(object: THREE.Object3D): THREE.Object3D | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (typeof current.userData?.equipmentId === "string") {
      return current;
    }
    current = current.parent;
  }
  return null;
}

export function bindPlant(root: THREE.Object3D): PlantBindings {
  const equipment = new Map<string, EquipmentBinding>();
  const xrayMeshes: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (typeof object.userData?.equipmentId === "string" && !equipment.has(object.userData.equipmentId)) {
      equipment.set(object.userData.equipmentId, { id: object.userData.equipmentId, object, materials: [], visual: null });
    }
  });
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) {
      return;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (mesh.userData?.[XRAY_FLAG]) {
      xrayMeshes.push(mesh);
    }
    if (!mesh.userData?.[STATEFUL_FLAG]) {
      return;
    }
    const owner = owningEquipment(mesh);
    const binding = owner ? equipment.get(owner.userData.equipmentId as string) : undefined;
    if (!binding || !(mesh.material instanceof THREE.MeshStandardMaterial)) {
      return;
    }
    const clone = mesh.material.clone();
    clone.name = `${mesh.material.name}@${binding.id}`;
    mesh.material = clone;
    binding.materials.push({ material: clone, baseColor: clone.color.clone() });
  });
  return { equipment, xrayMeshes };
}

const OFFLINE_TINT = new THREE.Color("#5b6573");
const SELECTED_EMISSIVE = new THREE.Color("#4c8dff");

export function applyVisualState(binding: EquipmentBinding, visual: EquipmentVisualState, selected: boolean, blinkPhase = 1): void {
  binding.visual = visual;
  for (const { material, baseColor } of binding.materials) {
    if (visual.severity === "OFFLINE") {
      material.color.copy(baseColor).lerp(OFFLINE_TINT, 0.6);
    } else {
      material.color.copy(baseColor);
    }
    if (visual.emissiveIntensity > 0) {
      material.emissive.set(visual.color);
      material.emissiveIntensity = visual.emissiveIntensity * (visual.blink ? blinkPhase : 1);
    } else if (selected) {
      material.emissive.copy(SELECTED_EMISSIVE);
      material.emissiveIntensity = 0.35;
    } else {
      material.emissive.setRGB(0, 0, 0);
      material.emissiveIntensity = 0;
    }
  }
}

export function applyXray(bindings: PlantBindings, enabled: boolean, ids: readonly string[] = ["C-101", "H-101"]): void {
  for (const id of ids) {
    const binding = bindings.equipment.get(id);
    if (!binding) {
      continue;
    }
    for (const { material } of binding.materials) {
      material.transparent = enabled;
      material.opacity = enabled ? 0.28 : 1;
      material.depthWrite = !enabled;
      material.needsUpdate = true;
    }
  }
  for (const mesh of bindings.xrayMeshes) {
    mesh.visible = true;
  }
}
