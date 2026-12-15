import type { BuildingPartSpec, EnvironmentLayout, Vec3 } from "@/lib/destruction";
import { RURAL, ruralUnit, type RuralQuality } from "./config";
import { ruralExclusions, type RuralFence } from "./geometry";
import type { RuralInstance } from "./instanceTypes";

export type RuralFarmDetails = {
  fences: RuralFence[];
  boxes: RuralInstance[];
  cylinders: RuralInstance[];
  cones: RuralInstance[];
  shrubs: RuralInstance[];
};

/** Procedural farmyard props: grain silo, hay bales, troughs, paddocks, and shrubs. */
export function planFarmDetails(
  layout: EnvironmentLayout,
  parts: readonly BuildingPartSpec[],
  seed: number,
  quality: RuralQuality,
): RuralFarmDetails {
  const exclusions = ruralExclusions(layout, parts);
  const fences: RuralFence[] = [];
  const boxes: RuralInstance[] = [];
  const cylinders: RuralInstance[] = [];
  const cones: RuralInstance[] = [];
  const shrubs: RuralInstance[] = [];

  const isClear = (x: number, z: number, pad = 0.75) =>
    !exclusions.some(
      (b) =>
        x >= b.minX - pad &&
        x <= b.maxX + pad &&
        z >= b.minZ - pad &&
        z <= b.maxZ + pad,
    );

  // Iconic grain silo behind-right of the farmhouse (matches v14-rural reference)
  const siloCandidates: Array<[number, number]> = [
    [13.4, -7.8],
    [15.2, -9.2],
    [11.8, -9.5],
  ];
  const siloSpot = siloCandidates.find(([x, z]) => isClear(x, z, 1.4)) ?? [14.2, -8.4];
  const [sx, sz] = siloSpot;
  cylinders.push({ position: [sx, 0.25, sz], scale: [2.8, 0.5, 2.8], color: "#8d8678" });
  cylinders.push({ position: [sx, 2.55, sz], scale: [2.45, 4.2, 2.45], color: "#c9bea9" });
  for (const ringY of [1.2, 2.1, 3.0, 3.9]) {
    cylinders.push({ position: [sx, ringY, sz], scale: [2.54, 0.1, 2.54], color: "#8e887d" });
  }
  cones.push({ position: [sx, 5.28, sz], scale: [2.65, 1.32, 2.65], color: "#998f82" });
  // Vertical chute along silo flank
  boxes.push({ position: [sx - 1.24, 2.4, sz + 0.35], scale: [0.36, 3.9, 0.42], color: "#a59b8a" });

  // Small tool shed / hay barn accent if clear
  const shedSpot: [number, number] = [21.6, -7.6];
  if (isClear(shedSpot[0], shedSpot[1], 1.5)) {
    const [tx, tz] = shedSpot;
    boxes.push({ position: [tx, 1.15, tz], scale: [3.2, 2.3, 2.6], color: "#b79974" });
    boxes.push({ position: [tx, 2.42, tz], scale: [3.55, 0.24, 2.95], rotation: [0.16, 0, 0], color: "#885d44" });
    boxes.push({ position: [tx, 0.9, tz + 1.32], scale: [1.1, 1.8, 0.08], color: "#684e39" });
  }

  // Rolled / stacked hay bales around silo and pasture edge
  const baleClusters: Array<[number, number]> = [
    [sx - 2.4, sz + 1.9],
    [sx + 2.2, sz + 1.4],
    [26.5, -5.2],
    [-11.8, 4.4],
  ];
  for (const [bx, bz] of baleClusters) {
    if (!isClear(bx, bz, 0.85)) continue;
    const count = quality === "low" ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const dx = (i - 1) * 0.96;
      const dz = (i % 2) * 0.45;
      cylinders.push({
        position: [bx + dx, 0.48, bz + dz],
        scale: [0.88, 0.92, 0.88],
        rotation: [Math.PI / 2, 0.25 + i * 0.22, 0],
        color: i % 2 === 0 ? "#ccb069" : "#bfa35d",
      });
    }
  }

  // Timber paddock fence segments bordering the crop fields
  const fields = layout.props.filter((p) => p.kind === "field");
  fields.forEach((field, idx) => {
    const fx = field.position[0];
    const fz = field.position[2];
    const fw = field.scale[0];
    const fd = field.scale[2];
    for (const side of [-1, 1]) {
      const px = fx + side * (fw / 2 + 0.35);
      if (!isClear(px, fz, 0.4)) continue;
      fences.push({
        id: `rural-paddock-${idx}-${side}`,
        position: [px, 0, fz],
        rotation: Math.PI / 2,
        width: Math.min(fd * 0.82, 9.2),
        height: 0.82,
        postCount: 6,
      });
    }
  });

  // Scattered low-poly field shrubs along back pasture line
  const shrubCount = quality === "low" ? 8 : quality === "medium" ? 14 : 22;
  for (let i = 0; i < shrubCount; i++) {
    const u = ruralUnit(seed + 71, `shrub:${i}:x`);
    const v = ruralUnit(seed + 71, `shrub:${i}:z`);
    const x = -22 + u * 52;
    const z = -14.5 + v * 9.5;
    if (!isClear(x, z, 0.9)) continue;
    const r = 0.45 + ruralUnit(seed + 71, `shrub:${i}:r`) * 0.52;
    const pos: Vec3 = [x, r * 0.55, z];
    shrubs.push({
      position: pos,
      scale: [r * 1.35, r * 0.95, r * 1.2],
      color: i % 3 === 0 ? "#667d4c" : i % 3 === 1 ? "#778e57" : "#5e7548",
    });
  }

  return { fences, boxes, cylinders, cones, shrubs };
}
