import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildPlant, countDrawCalls, findEquipmentId, PLANT_LAYOUT, STATEFUL_FLAG, XRAY_FLAG } from "./plantGeometry";
import { applyVisualState, applyXray, bindPlant } from "./equipmentBindings";
import { equipmentVisualState } from "../domain/visualState";

describe("procedural CDU plant", () => {
  const plant = buildPlant();

  it("contains every equipment group at its layout position", () => {
    for (const [id, layout] of Object.entries(PLANT_LAYOUT)) {
      const group = plant.getObjectByName(id);
      expect(group?.userData.equipmentId).toBe(id);
      expect(group?.position.toArray()).toEqual(layout.position);
    }
  });

  it("keeps draw calls low through merging and instancing", () => {
    expect(countDrawCalls(plant)).toBeLessThan(45);
    const instanced: THREE.InstancedMesh[] = [];
    plant.traverse((object) => {
      if ((object as THREE.InstancedMesh).isInstancedMesh) {
        instanced.push(object as THREE.InstancedMesh);
      }
    });
    const trays = instanced.find((mesh) => mesh.name === "C-101:trays");
    expect(trays?.count).toBeGreaterThanOrEqual(35);
    expect(trays?.userData[XRAY_FLAG]).toBe(true);
    expect(instanced.reduce((sum, mesh) => sum + mesh.count, 0)).toBeGreaterThan(250);
  });

  it("resolves the owning equipment for any picked mesh", () => {
    const column = plant.getObjectByName("C-101");
    const stateful = column?.children.find((child) => child.userData[STATEFUL_FLAG]);
    expect(findEquipmentId(stateful ?? null)).toBe("C-101");
    expect(findEquipmentId(plant.getObjectByName("piping") ?? null)).toBeNull();
  });

  it("binds per-equipment materials so colouring one pump leaves the spare untouched", () => {
    const bindings = bindPlant(buildPlant());
    const pump = bindings.equipment.get("P-101");
    const spare = bindings.equipment.get("P-101B");
    expect(pump?.materials.length).toBeGreaterThan(0);
    const now = Date.now();
    const critical = equipmentVisualState({ equipmentId: "P-101", values: { "P-101.FLOW": 0 }, snapshotTs: now, now });
    applyVisualState(pump!, critical, false);
    expect(pump!.materials[0].material.emissive.getHexString()).toBe("e5484d");
    expect(spare!.materials[0].material.emissive.getHex()).toBe(0);
    applyXray(bindings, true);
    expect(bindings.equipment.get("C-101")!.materials[0].material.opacity).toBeLessThan(1);
  });
});
