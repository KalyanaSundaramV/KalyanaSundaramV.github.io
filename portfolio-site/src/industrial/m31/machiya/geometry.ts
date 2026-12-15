import type { BuildingPartSpec, EnvironmentProp } from "@/lib/destruction";
import { MACHIYA, type BoxInstance, type MachiyaQuality, type Vec3 } from "./config";

function paverTone(index: number): string {
  const tones = MACHIYA.colors.pavingTones;
  const pick = ((index * 7 + (index >> 2) * 3) % tones.length + tones.length) % tones.length;
  return tones[pick];
}

function crossesCrossLane(x: number, halfLen = 0.2): boolean {
  return Math.abs(x - MACHIYA.roads.crossLaneX) < 1.65 + halfLen;
}

/** All details are deterministic. No per-frame work and no separate collision meshes. */
export function centeredPavers(quality: MachiyaQuality): BoxInstance[] {
  const count = MACHIYA.budgets[quality].pavers;
  const results: BoxInstance[] = [];
  // Two narrow rows immediately OUTSIDE the original moving-vehicle lane,
  // extending continuously along the full visible village road corridor.
  for (let i = 0; i < count; i++) {
    const row = i % 2;
    const t = Math.floor(i / 2) / Math.max(1, Math.ceil(count / 2) - 1);
    const x = -104 + t * 208;
    if (crossesCrossLane(x, 0.22)) continue;
    const z = MACHIYA.roads.laneZ + (row === 0 ? -2.04 : 2.04);
    const worn = (i % 5 === 0) ? 0.011 : 0.014;
    results.push({
      position: [x, 0.011 + (i % 3) * 0.0012, z],
      scale: [0.42 + (i % 3) * 0.08, worn, 0.14 + (i % 2) * 0.025],
      yaw: Math.sin(i * 3.7) * 0.04,
      color: paverTone(i),
    });
  }
  return results;
}

export function crossingPavers(quality: MachiyaQuality): BoxInstance[] {
  if (quality === "low") return [];
  const results: BoxInstance[] = [];
  const count = quality === "medium" ? 96 : 140;
  const step = 204 / (count - 1);
  for (let i = 0; i < count; i++) {
    const z = -102 + i * step;
    // Keep the main road intersection free of decoration and false physical steps.
    if (z > 7.6 && z < 12.1) continue;
    for (const side of [-1, 1]) {
      const idx = i * 2 + (side > 0 ? 1 : 0);
      results.push({
        position: [MACHIYA.roads.crossLaneX + side * 1.46, 0.041 + (idx % 3) * 0.001, z],
        scale: [0.22 + (idx % 2) * 0.04, 0.011, 0.44 + (idx % 3) * 0.06],
        yaw: Math.sin(idx * 2.9) * 0.032,
        color: paverTone(idx + 3),
      });
    }
  }
  return results;
}

export function machiyaGroutAndGutters(quality: MachiyaQuality): {
  grout: BoxInstance[];
  gutters: BoxInstance[];
  wear: BoxInstance[];
} {
  const grout: BoxInstance[] = [];
  const gutters: BoxInstance[] = [];
  const wear: BoxInstance[] = [];

  // Recessed dark mortar bedding beneath main lane paver shoulders, split cleanly at crossLaneX.
  const roadMinX = -106;
  const roadMaxX = 106;
  const leftSpan = (MACHIYA.roads.crossLaneX - 1.68) - roadMinX;
  const leftCenter = (roadMinX + (MACHIYA.roads.crossLaneX - 1.68)) * 0.5;
  const rightStart = MACHIYA.roads.crossLaneX + 1.68;
  const rightSpan = roadMaxX - rightStart;
  const rightCenter = (rightStart + roadMaxX) * 0.5;

  for (const side of [-1, 1]) {
    const gutterZ = MACHIYA.roads.laneZ + side * 1.86;
    const shoulderZ = MACHIYA.roads.laneZ + side * 2.04;
    for (const [cx, span] of [[leftCenter, leftSpan], [rightCenter, rightSpan]] as const) {
      grout.push(
        { position: [cx, 0.005, gutterZ], scale: [span, 0.009, 0.14] },
        { position: [cx, 0.004, shoulderZ], scale: [span, 0.008, 0.28] },
      );
      wear.push({
        position: [cx, 0.003, MACHIYA.roads.laneZ + side * 2.20],
        scale: [span, 0.006, 0.08],
      });
    }
    // Hand-dressed granite gutter cap stones extending along the full E-W corridor.
    const capCount = quality === "low" ? 130 : quality === "medium" ? 210 : 280;
    for (let i = 0; i < capCount; i++) {
      const t = i / (capCount - 1);
      const x = -105 + t * 210;
      if (crossesCrossLane(x, 0.25)) continue;
      const edgeTint = i % 7 === 0 ? MACHIYA.colors.curbWear
        : i % 2 === 0 ? MACHIYA.colors.gutter : MACHIYA.colors.gutterEdge;
      gutters.push({
        position: [x, 0.016 + (i % 2) * 0.001, MACHIYA.roads.laneZ + side * 1.79],
        scale: [0.66, 0.016, 0.075],
        yaw: Math.sin(i * 4.1 + side) * 0.015,
        color: edgeTint,
      });
      gutters.push({
        position: [x, 0.015 + ((i + 1) % 2) * 0.001, MACHIYA.roads.laneZ + side * 1.93],
        scale: [0.66, 0.014, 0.07],
        yaw: Math.sin(i * 3.3 - side) * 0.015,
        color: i % 5 === 0 ? MACHIYA.colors.curbWear : MACHIYA.colors.gutterEdge,
      });
    }
  }

  // Vertical cross-lane mortar joints & gutter curbs extending along the full N-S road.
  for (const [zStart, zEnd] of [[-105, 7.6], [12.1, 105]] as const) {
    const spanZ = zEnd - zStart;
    const centerZ = (zStart + zEnd) * 0.5;
    for (const side of [-1, 1]) {
      grout.push({
        position: [MACHIYA.roads.crossLaneX + side * 1.46, 0.036, centerZ],
        scale: [0.34, 0.007, spanZ],
      });
      const step = 0.85;
      for (let z = zStart + 0.4; z < zEnd - 0.3; z += step) {
        const idx = Math.round((z + 110) * 3) + side;
        gutters.push({
          position: [MACHIYA.roads.crossLaneX + side * 1.62, 0.042, z],
          scale: [0.08, 0.013, 0.72],
          color: idx % 3 === 0 ? MACHIYA.colors.curbWear : MACHIYA.colors.gutter,
        });
      }
    }
  }

  return { grout, gutters, wear };
}

export function lanternSpots(quality: MachiyaQuality): Vec3[] {
  const n = MACHIYA.budgets[quality].lanterns;
  const candidates: Vec3[] = [
    // Core village E-W roadside lanterns
    [-24.6, 0, 7.45], [-18.0, 0, 7.45], [-5.0, 0, 12.5],
    [12.2, 0, 7.45], [19.9, 0, 7.45], [24.7, 0, 7.45],
    // Extended E-W roadside lantern markers
    [-36.0, 0, 7.45], [-49.0, 0, 7.45], [-64.0, 0, 7.45], [-80.0, 0, 7.45],
    [36.0, 0, 7.45], [49.0, 0, 7.45], [64.0, 0, 7.45], [80.0, 0, 7.45],
    // Extended N-S cross-lane roadside lantern markers
    [-10.6, 0, -4.0], [-15.9, 0, -18.0], [-10.6, 0, -34.0], [-15.9, 0, -52.0], [-10.6, 0, -72.0],
    [-10.6, 0, 22.0], [-15.9, 0, 38.0], [-10.6, 0, 56.0], [-15.9, 0, 74.0],
    [-27.2, 0, 7.45],
  ];
  return candidates.slice(0, n);
}

export function gardenStones(quality: MachiyaQuality): BoxInstance[] {
  const n = MACHIYA.budgets[quality].gardenStones;
  const arr: BoxInstance[] = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? -1 : 1;
    const x = -22.5 + (i % 7) * 7.2;
    const z = side > 0 ? -12.6 - Math.floor(i / 7) * 1.0 : 13.0 + Math.floor(i / 7) * .7;
    arr.push({
      position: [x, .042, z],
      scale: [.53 + (i % 3) * .12, .10, .35 + ((i * 2) % 3) * .11],
      yaw: Math.sin(i * 2.13) * .7,
    });
  }
  return arr;
}

/** Conservative footprint guard; district decorations never become new collision obstacles. */
export function clearsLegacyProps(
  spot: Vec3, props: readonly EnvironmentProp[], margin = .45,
): boolean {
  return props.every(prop => {
    if (!["building", "market", "tree", "utility-pole"].includes(prop.kind)) return true;
    const yaw = prop.rotation ?? 0;
    const hx = (Math.abs(Math.cos(yaw))*prop.scale[0] +
                Math.abs(Math.sin(yaw))*prop.scale[2]) / 2;
    const hz = (Math.abs(Math.sin(yaw))*prop.scale[0] +
                Math.abs(Math.cos(yaw))*prop.scale[2]) / 2;
    return Math.abs(spot[0]-prop.position[0]) > hx + margin ||
      Math.abs(spot[2]-prop.position[2]) > hz + margin;
  });
}

export function safeMachiyaBuildingHeight(prop: EnvironmentProp) {
  return Math.max(2.5, prop.scale[1]);
}

/** Front lattice follows native part IDs and hides once damage is registered. */
export function heroLatticeInstances(
  parts: readonly BuildingPartSpec[],
  failures: Readonly<Record<string, unknown>>,
  revisions: Readonly<Record<string, number>>,
  quality: MachiyaQuality = "high",
): BoxInstance[] {
  if (quality === "low") return [];
  const nodes: BoxInstance[] = [];
  for (const windowPart of parts) {
    if (windowPart.kind !== "window" || windowPart.position[2] < 3.3) continue;
    if (failures[windowPart.id] || (revisions[windowPart.id] ?? 0) > 0) continue;
    // A destroyed facade immediately removes its attached (non-physical) paper grille.
    if (parts.some(part => part.kind === "wall" && Boolean(failures[part.id]) &&
      Math.abs(part.position[2] - windowPart.position[2]) < 0.48 &&
      Math.abs(part.position[0] - windowPart.position[0]) < 0.85 &&
      Math.abs(part.position[1] - windowPart.position[1]) < 1.12)) continue;
    const [x, y, z] = windowPart.position;
    const [w, h, depth] = windowPart.scale;
    const front = z + depth / 2 + .026;
    const columns = quality === "medium" ? 2 : 3;
    for (let j = 1; j <= columns; j++) {
      nodes.push({ position: [x - w/2 + w*j/(columns+1), y, front],
        scale: [.023, h*.95, .024] });
    }
    for (let j = 1; j <= 2; j++) {
      nodes.push({ position: [x, y - h/2 + h*j/3, front],
        scale: [w*.98, .022, .024] });
    }
  }
  return nodes;
}

/** Safely outside the primary structural target / road and within world ground. */
export function artClearanceIssues(): string[] {
  const errors: string[] = [];
  for (const quality of ["low", "medium", "high", "ultra"] as MachiyaQuality[]) {
    const { grout, gutters, wear } = machiyaGroutAndGutters(quality);
    for (const item of [
      ...centeredPavers(quality),
      ...crossingPavers(quality),
      ...gardenStones(quality),
      ...grout,
      ...gutters,
      ...wear,
    ]) {
      const [x, y, z] = item.position;
      if (x < MACHIYA.district.xMin || x > MACHIYA.district.xMax ||
          z < MACHIYA.district.zMin || z > MACHIYA.district.zMax ||
          y < 0 || y > .16) errors.push(`${quality}: invalid pavement ${x},${y},${z}`);
    }
  }
  return errors;
}
