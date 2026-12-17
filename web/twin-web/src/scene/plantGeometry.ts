import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Vec3 = [number, number, number];

export interface EquipmentLayout {
  position: Vec3;
  rotationY: number;
  label: Vec3;
  focus: Vec3;
  footprintRadius: number;
}

export const PLANT_LAYOUT: Record<string, EquipmentLayout> = {
  "C-101": { position: [0, 0, 0], rotationY: 0, label: [3.4, 24, 0], focus: [0, 14, 0], footprintRadius: 4.2 },
  "H-101": { position: [-12, 0, 0], rotationY: 0, label: [-12, 16.5, 2.2], focus: [-12, 8, 0], footprintRadius: 4.6 },
  "P-101": { position: [10, 0, -4], rotationY: Math.PI, label: [10, 6.2, -5.75], focus: [10, 1, -4], footprintRadius: 2 },
  "P-101B": { position: [10, 0, -7.5], rotationY: Math.PI, label: [10, 2.6, -7.5], focus: [10, 1, -7.5], footprintRadius: 2 }
};

export const HEATER_BURNERS: Vec3[] = [
  [-13.5, 2.75, -1],
  [-10.5, 2.75, -1],
  [-13.5, 2.75, 1],
  [-10.5, 2.75, 1]
];

export const HEATER_FIREBOX_CENTER: Vec3 = [-12, 6.5, 0];

export const PLANT_ROOT_NAME = "PlantAX-CDU-1";
export const STATEFUL_FLAG = "stateful";
export const XRAY_FLAG = "xray";

export interface PlantMaterials {
  steel: THREE.MeshStandardMaterial;
  casing: THREE.MeshStandardMaterial;
  structure: THREE.MeshStandardMaterial;
  safety: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  pipe: THREE.MeshStandardMaterial;
  insulated: THREE.MeshStandardMaterial;
  motor: THREE.MeshStandardMaterial;
  grating: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  tray: THREE.MeshStandardMaterial;
  refractory: THREE.MeshStandardMaterial;
}

function material(name: string, color: string, metalness: number, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  const created = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  created.name = name;
  return created;
}

export function createPlantMaterials(): PlantMaterials {
  return {
    steel: material("steel", "#9aa4ae", 0.55, 0.42),
    casing: material("heater-casing", "#8a8f96", 0.45, 0.55),
    structure: material("structure", "#4b535d", 0.5, 0.6),
    safety: material("safety-yellow", "#e0b100", 0.2, 0.55),
    concrete: material("concrete", "#a29e95", 0, 0.95),
    pipe: material("pipe", "#7b8794", 0.6, 0.45),
    insulated: material("insulated", "#c9d0d7", 0.75, 0.3),
    motor: material("motor", "#2f6db5", 0.35, 0.45),
    grating: material("grating", "#5d6670", 0.5, 0.7, { side: THREE.DoubleSide }),
    glass: material("sight-glass", "#9fc6e0", 0.1, 0.05, { transparent: true, opacity: 0.18, depthWrite: false }),
    tray: material("tray", "#b0b8c0", 0.6, 0.4),
    refractory: material("refractory", "#6b4a3a", 0, 0.9)
  };
}

const UP = new THREE.Vector3(0, 1, 0);

function placed(geometry: THREE.BufferGeometry, position: Vec3, rotation: Vec3 = [0, 0, 0]): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(1, 1, 1)
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

function box(size: Vec3, position: Vec3, rotation?: Vec3): THREE.BufferGeometry {
  return placed(new THREE.BoxGeometry(...size), position, rotation);
}

function vertical(radiusTop: number, radiusBottom: number, y0: number, y1: number, x = 0, z = 0, segments = 32): THREE.BufferGeometry {
  return placed(new THREE.CylinderGeometry(radiusTop, radiusBottom, y1 - y0, segments), [x, (y0 + y1) / 2, z]);
}

function alongX(radius: number, x0: number, x1: number, y: number, z = 0, segments = 24): THREE.BufferGeometry {
  return placed(new THREE.CylinderGeometry(radius, radius, x1 - x0, segments), [(x0 + x1) / 2, y, z], [0, 0, Math.PI / 2]);
}

export function cylinderBetween(start: Vec3, end: Vec3, radius: number, segments = 12): THREE.BufferGeometry {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments, 1, true);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize());
  const midpoint = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  geometry.applyMatrix4(new THREE.Matrix4().compose(midpoint, quaternion, new THREE.Vector3(1, 1, 1)));
  return geometry;
}

export function pipeRunGeometries(points: Vec3[], radius: number): THREE.BufferGeometry[] {
  const geometries: THREE.BufferGeometry[] = [];
  for (let index = 1; index < points.length; index += 1) {
    geometries.push(cylinderBetween(points[index - 1], points[index], radius));
  }
  for (let index = 1; index < points.length - 1; index += 1) {
    geometries.push(placed(new THREE.SphereGeometry(radius * 1.04, 12, 8), points[index]));
  }
  return geometries;
}

function positionsAndNormals(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const normalized = geometry.index ? geometry : geometry.setIndex([...Array(geometry.attributes.position.count).keys()]);
  for (const name of Object.keys(normalized.attributes)) {
    if (!["position", "normal"].includes(name)) {
      normalized.deleteAttribute(name);
    }
  }
  return normalized;
}

export class PartCollector {
  private readonly parts = new Map<THREE.Material, { geometries: THREE.BufferGeometry[]; flags: Record<string, boolean> }>();

  add(target: THREE.Material, geometry: THREE.BufferGeometry | THREE.BufferGeometry[], flags: Record<string, boolean> = {}): this {
    const entry = this.parts.get(target) ?? { geometries: [], flags };
    entry.geometries.push(...(Array.isArray(geometry) ? geometry : [geometry]));
    this.parts.set(target, entry);
    return this;
  }

  build(prefix: string): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [target, entry] of this.parts) {
      const merged = mergeGeometries(entry.geometries.map(positionsAndNormals), false);
      if (!merged) {
        continue;
      }
      entry.geometries.forEach((geometry) => geometry.dispose());
      const mesh = new THREE.Mesh(merged, target);
      mesh.name = `${prefix}:${target.name}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      Object.assign(mesh.userData, entry.flags);
      meshes.push(mesh);
    }
    return meshes;
  }
}

function instanced(name: string, geometry: THREE.BufferGeometry, target: THREE.Material, matrices: THREE.Matrix4[], flags: Record<string, boolean> = {}): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, target, matrices.length);
  matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  Object.assign(mesh.userData, flags);
  return mesh;
}

const translation = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

function ladderParts(collector: PartCollector, materials: PlantMaterials, base: Vec3, height: number, outward: "x" | "z"): THREE.Matrix4[] {
  const [x, y, z] = base;
  const halfWidth = 0.25;
  const offsets: Vec3[] = outward === "x" ? [[0, 0, -halfWidth], [0, 0, halfWidth]] : [[-halfWidth, 0, 0], [halfWidth, 0, 0]];
  for (const offset of offsets) {
    collector.add(materials.safety, cylinderBetween([x + offset[0], y, z + offset[2]], [x + offset[0], y + height, z + offset[2]], 0.035, 6));
  }
  const rungs: THREE.Matrix4[] = [];
  const rotation = outward === "x" ? new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)) : new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  for (let rungY = y + 0.3; rungY < y + height; rungY += 0.3) {
    rungs.push(new THREE.Matrix4().compose(new THREE.Vector3(x, rungY, z), rotation, new THREE.Vector3(1, 1, 1)));
  }
  return rungs;
}

function equipmentGroup(id: string): THREE.Group {
  const layout = PLANT_LAYOUT[id];
  const group = new THREE.Group();
  group.name = id;
  group.userData.equipmentId = id;
  group.position.set(...layout.position);
  group.rotation.y = layout.rotationY;
  return group;
}

function buildColumn(materials: PlantMaterials): THREE.Group {
  const group = equipmentGroup("C-101");
  const body = new PartCollector();
  const plain = new PartCollector();
  const lowerRadius = 2.4;
  const upperRadius = 1.8;
  body.add(materials.steel, [
    vertical(lowerRadius, lowerRadius, 0.4, 3, 0, 0, 40),
    vertical(lowerRadius, lowerRadius, 3, 14, 0, 0, 40),
    vertical(upperRadius, lowerRadius, 14, 16, 0, 0, 40),
    vertical(upperRadius, upperRadius, 16, 32, 0, 0, 40),
    placed(new THREE.SphereGeometry(upperRadius, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), [0, 32, 0])
  ]);
  plain.add(materials.concrete, vertical(3.3, 3.3, 0, 0.4, 0, 0, 40));
  const nozzles: Array<[number, number]> = [[5, Math.PI], [22, Math.PI / 2], [16, Math.PI / 2], [30, Math.PI]];
  for (const [y, angle] of nozzles) {
    const radius = y < 14 ? lowerRadius : upperRadius;
    plain.add(materials.steel, placed(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 20), [Math.cos(angle) * (radius + 0.25), y, Math.sin(angle) * (radius + 0.25)], [0, -angle, Math.PI / 2]));
  }
  const lowerLevels = [7, 12];
  const upperLevels = [18, 23, 28, 32.6];
  const flat = new THREE.Euler(-Math.PI / 2, 0, 0);
  const levelMatrix = (y: number) => new THREE.Matrix4().compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion().setFromEuler(flat), new THREE.Vector3(1, 1, 1));
  const railMatrix = (y: number) => new THREE.Matrix4().compose(new THREE.Vector3(0, y + 1.1, 0), new THREE.Quaternion().setFromEuler(flat), new THREE.Vector3(1, 1, 1));
  group.add(instanced("C-101:platform-lower", new THREE.RingGeometry(lowerRadius + 0.05, 3.6, 40, 1), materials.grating, lowerLevels.map(levelMatrix)));
  group.add(instanced("C-101:platform-upper", new THREE.RingGeometry(upperRadius + 0.05, 3.0, 36, 1), materials.grating, upperLevels.map(levelMatrix)));
  group.add(instanced("C-101:rail-lower", new THREE.TorusGeometry(3.55, 0.035, 6, 48), materials.safety, lowerLevels.map(railMatrix)));
  group.add(instanced("C-101:rail-upper", new THREE.TorusGeometry(2.95, 0.035, 6, 44), materials.safety, upperLevels.map(railMatrix)));
  const rungs = [
    ...ladderParts(plain, materials, [3.0, 0.4, 0], 11.6, "x"),
    ...ladderParts(plain, materials, [2.65, 12, 0], 20.6, "x")
  ];
  group.add(instanced("C-101:ladder-rungs", new THREE.CylinderGeometry(0.022, 0.022, 0.5, 6), materials.safety, rungs));
  const trays: THREE.Matrix4[] = [];
  for (let y = 4; y <= 13.5; y += 0.62) {
    trays.push(new THREE.Matrix4().compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion(), new THREE.Vector3(lowerRadius - 0.08, 1, lowerRadius - 0.08)));
  }
  for (let y = 16.6; y <= 31.4; y += 0.62) {
    trays.push(new THREE.Matrix4().compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion(), new THREE.Vector3(upperRadius - 0.08, 1, upperRadius - 0.08)));
  }
  group.add(instanced("C-101:trays", new THREE.CylinderGeometry(1, 1, 0.05, 28), materials.tray, trays, { [XRAY_FLAG]: true }));
  body.build("C-101").forEach((mesh) => {
    mesh.userData[STATEFUL_FLAG] = true;
    group.add(mesh);
  });
  plain.build("C-101").forEach((mesh) => group.add(mesh));
  return group;
}

function buildHeater(materials: PlantMaterials): THREE.Group {
  const group = equipmentGroup("H-101");
  const body = new PartCollector();
  const plain = new PartCollector();
  body.add(materials.casing, [
    box([6, 0.2, 5], [0, 2.6, 0]),
    box([6, 8, 0.2], [0, 6.5, -2.5]),
    box([0.2, 8, 5], [-3, 6.5, 0]),
    box([0.2, 8, 5], [3, 6.5, 0]),
    box([6, 0.2, 5], [0, 10.5, 0]),
    box([4, 3, 3.2], [0, 12.1, 0]),
    vertical(0.75, 1.7, 13.6, 15.1, 0, 0, 24),
    vertical(0.6, 0.6, 15.1, 30, 0, 0, 24)
  ]);
  for (const x of [-1.5, 1.5]) {
    for (const z of [-1, 1]) {
      plain.add(materials.refractory, vertical(0.32, 0.36, 2.7, 2.95, x, z, 16));
    }
  }
  for (const [x, z] of [[-2.7, -2.2], [2.7, -2.2], [-2.7, 2.2], [2.7, 2.2]] as const) {
    plain.add(materials.structure, box([0.35, 2.5, 0.35], [x, 1.25, z]));
  }
  plain.add(materials.concrete, box([7, 0.3, 6], [0, 0.15, 0]));
  plain.add(materials.glass, box([6, 7.8, 0.04], [0, 6.5, 2.5]));
  plain.add(materials.grating, box([4.8, 0.06, 4.4], [0, 10.75, 0]));
  plain.add(materials.safety, [
    cylinderBetween([-2.4, 11.85, 2.2], [2.4, 11.85, 2.2], 0.035, 6),
    cylinderBetween([-2.4, 11.85, -2.2], [2.4, 11.85, -2.2], 0.035, 6),
    cylinderBetween([-2.4, 11.85, -2.2], [-2.4, 11.85, 2.2], 0.035, 6),
    cylinderBetween([2.4, 11.85, -2.2], [2.4, 11.85, 2.2], 0.035, 6)
  ]);
  const rungs = ladderParts(plain, materials, [3.35, 0.3, 1.6], 10.4, "x");
  group.add(instanced("H-101:ladder-rungs", new THREE.CylinderGeometry(0.022, 0.022, 0.5, 6), materials.safety, rungs));
  const tubes: THREE.Matrix4[] = [];
  for (let x = -2.4; x <= 2.41; x += 0.6) {
    tubes.push(translation(x, 6.6, -2.2));
  }
  for (let z = -1.8; z <= 1.81; z += 0.6) {
    tubes.push(translation(-2.7, 6.6, z), translation(2.7, 6.6, z));
  }
  group.add(instanced("H-101:radiant-tubes", new THREE.CylinderGeometry(0.09, 0.09, 7.2, 10), materials.insulated, tubes));
  body.build("H-101").forEach((mesh) => {
    mesh.userData[STATEFUL_FLAG] = true;
    group.add(mesh);
  });
  plain.build("H-101").forEach((mesh) => group.add(mesh));
  return group;
}

function buildPump(id: string, materials: PlantMaterials): THREE.Group {
  const group = equipmentGroup(id);
  const body = new PartCollector();
  const plain = new PartCollector();
  plain.add(materials.concrete, box([3.2, 0.3, 1.5], [0, 0.15, 0]));
  plain.add(materials.structure, box([2.9, 0.15, 1.1], [0.1, 0.375, 0]));
  body.add(materials.steel, [
    alongX(0.52, -1.0, -0.62, 0.95, 0, 28),
    alongX(0.2, -1.45, -1.0, 0.95, 0, 16),
    vertical(0.16, 0.16, 1.4, 1.8, -0.81, 0, 16),
    alongX(0.21, -0.62, -0.12, 0.95, 0, 16),
    box([0.5, 0.5, 0.7], [-0.81, 0.65, 0])
  ]);
  body.add(materials.motor, [alongX(0.42, 0.28, 1.45, 0.95, 0, 28), alongX(0.38, 1.45, 1.62, 0.95, 0, 24), box([0.3, 0.26, 0.32], [0.85, 1.46, 0]), box([1.0, 0.4, 0.7], [0.86, 0.6, 0])]);
  plain.add(materials.safety, box([0.38, 0.4, 0.46], [0.08, 0.95, 0]));
  plain.add(materials.steel, [alongX(0.27, -1.52, -1.45, 0.95, 0, 20), vertical(0.24, 0.24, 1.8, 1.86, -0.81, 0, 20)]);
  body.build(id).forEach((mesh) => {
    mesh.userData[STATEFUL_FLAG] = true;
    group.add(mesh);
  });
  plain.build(id).forEach((mesh) => group.add(mesh));
  return group;
}

const RACK_Z = [8, 10];
const RACK_X_START = -18;
const RACK_X_END = 18;
const RACK_TIER_Y = 7;

function buildPipeRack(materials: PlantMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = "pipe-rack";
  const columns: THREE.Matrix4[] = [];
  const beams: THREE.Matrix4[] = [];
  for (let x = RACK_X_START; x <= RACK_X_END; x += 4) {
    for (const z of RACK_Z) {
      columns.push(translation(x, RACK_TIER_Y / 2, z));
    }
    beams.push(translation(x, RACK_TIER_Y, 9), translation(x, 4.8, 9));
  }
  group.add(instanced("rack:columns", new THREE.BoxGeometry(0.3, RACK_TIER_Y, 0.3), materials.structure, columns));
  group.add(instanced("rack:beams", new THREE.BoxGeometry(0.3, 0.3, 2.4), materials.structure, beams));
  const stringers = new PartCollector();
  for (const z of RACK_Z) {
    stringers.add(materials.structure, [box([RACK_X_END - RACK_X_START, 0.25, 0.25], [0, RACK_TIER_Y, z]), box([RACK_X_END - RACK_X_START, 0.25, 0.25], [0, 4.8, z])]);
  }
  stringers.build("rack").forEach((mesh) => group.add(mesh));
  return group;
}

export interface ProductLine {
  id: string;
  drawY: number;
  x: number;
  laneZ: number;
  radius: number;
  columnRadius: number;
}

export const PRODUCT_LINES: ProductLine[] = [
  { id: "NAPHTHA", drawY: 34.2, x: -0.9, laneZ: 9.6, radius: 0.18, columnRadius: 0 },
  { id: "KERO", drawY: 22, x: -0.3, laneZ: 9.2, radius: 0.13, columnRadius: 1.8 },
  { id: "DIESEL", drawY: 16.6, x: 0.3, laneZ: 8.8, radius: 0.15, columnRadius: 1.8 },
  { id: "RESID", drawY: 2.2, x: 0.9, laneZ: 8.4, radius: 0.2, columnRadius: 2.4 }
];

function buildPiping(materials: PlantMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = "piping";
  const cold = new PartCollector();
  const hot = new PartCollector();
  const rackTop = RACK_TIER_Y + 0.35;
  cold.add(materials.pipe, pipeRunGeometries([[17, 0.95, 8], [17, 0.95, -7.5], [11.52, 0.95, -7.5]], 0.27));
  cold.add(materials.pipe, pipeRunGeometries([[17, 0.95, -4], [11.52, 0.95, -4]], 0.27));
  cold.add(materials.pipe, pipeRunGeometries([[10.81, 1.86, -7.5], [10.81, 3.4, -7.5], [10.81, 3.4, -4]], 0.2));
  cold.add(materials.pipe, pipeRunGeometries([[10.81, 1.86, -4], [10.81, 5.1, -4], [10.81, 5.1, 9], [-10.6, 5.1, 9], [-10.6, 13.0, 9], [-10.6, 13.0, 1.6]], 0.22));
  hot.add(materials.insulated, pipeRunGeometries([[-9.1, 5, 0], [-2.35, 5, 0]], 0.36));
  for (const line of PRODUCT_LINES) {
    const startZ = line.columnRadius === 0 ? 0 : Math.sqrt(Math.max(0, line.columnRadius ** 2 - line.x ** 2));
    const startY = line.columnRadius === 0 ? 32.85 : line.drawY;
    const points: Vec3[] = [
      [line.x, startY, startZ],
      ...(line.columnRadius === 0 ? ([[line.x, line.drawY, startZ]] as Vec3[]) : []),
      [line.x, line.drawY, 4.3 + line.x * 0.2],
      [line.x, rackTop, 4.3 + line.x * 0.2],
      [line.x, rackTop, line.laneZ],
      [RACK_X_END, rackTop, line.laneZ]
    ];
    const target = line.id === "RESID" ? hot : cold;
    target.add(line.id === "RESID" ? materials.insulated : materials.pipe, pipeRunGeometries(points, line.radius));
  }
  [...cold.build("piping"), ...hot.build("piping-hot")].forEach((mesh) => group.add(mesh));
  return group;
}

export function buildPlant(materials: PlantMaterials = createPlantMaterials()): THREE.Group {
  const root = new THREE.Group();
  root.name = PLANT_ROOT_NAME;
  root.add(buildColumn(materials));
  root.add(buildHeater(materials));
  root.add(buildPump("P-101", materials));
  root.add(buildPump("P-101B", materials));
  root.add(buildPipeRack(materials));
  root.add(buildPiping(materials));
  root.updateMatrixWorld(true);
  return root;
}

export function findEquipmentId(object: THREE.Object3D | null): string | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    const id = current.userData?.equipmentId;
    if (typeof id === "string") {
      return id;
    }
    current = current.parent;
  }
  return null;
}

export function countDrawCalls(root: THREE.Object3D): number {
  let count = 0;
  root.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) {
      count += 1;
    }
  });
  return count;
}
