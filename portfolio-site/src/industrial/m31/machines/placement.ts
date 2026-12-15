import type { BoundsXZ, GroundQuery, MachinePoint } from "./types";

export type RigType = "crane" | "crusher";
export type RigPlan = {
  yaw: number; scale: number; groundY: number; safe: boolean; clearance: number;
  /** World-space track support points; suitable for debug overlays and terrain checks. */
  supports: readonly MachinePoint[];
};

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const FOOTPRINTS: Record<RigType, readonly (readonly [number, number, number])[]> = {
  // [local X, local Z, horizontal clearance radius]; no swing-contact zone in target building.
  crane: [[6.5, -1.5, .32], [6.5, 1.5, .32], [8.2, -1.5, .52],
    [8.2, 1.5, .52], [9.95, -1.5, .38], [9.95, 1.5, .38],
    [10.1, 0, .55], [7.1, 0, .4]],
  crusher: [[4.7, -1.45, .45], [4.7, 1.45, .45], [6.25, -1.45, .5],
    [6.25, 1.45, .5], [7.95, -1.45, .48], [7.95, 1.45, .48]],
};
export function machineScale(buildingHeight?: number): number {
  // Typical pedestrian = 1.7m, tracked chassis = 1.8m; never scale with huge scene extents.
  return Number.isFinite(buildingHeight) && buildingHeight! > 0
    ? clamp(buildingHeight! / 8, .68, 1.06) : 1;
}
export function rotateLocal(target: MachinePoint, yaw: number, x: number, z: number): MachinePoint {
  return [target[0] + x * Math.cos(yaw) + z * Math.sin(yaw),
    target[1], target[2] - x * Math.sin(yaw) + z * Math.cos(yaw)];
}
/**
 * Validate the COMPLETE solid tracked chassis, not just its perimeter samples.
 * Bounds are conservative projections of the procedural Tracks mesh in MachineActor.
 * The jaw/ball contact zone is deliberately excluded: striking the target is intended.
 * SAT on ground XZ avoids walking a large scene mesh or creating physics bodies.
 */
export function chassisOverlapsBox(
  type: RigType, target: MachinePoint, yaw: number, scale: number,
  obstacle: BoundsXZ, margin = .12,
): boolean {
  const chassis = type === "crane"
    ? { x: 8.35, halfLength: 1.98, halfWidth: 1.4 }
    : { x: 6.3, halfLength: 1.94, halfWidth: 1.4 };
  const centre = rotateLocal(target, yaw, chassis.x * scale, 0);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const halfX = chassis.halfLength * scale + margin;
  const halfZ = chassis.halfWidth * scale + margin;
  const boxCx = (obstacle.minX + obstacle.maxX) / 2;
  const boxCz = (obstacle.minZ + obstacle.maxZ) / 2;
  const boxHx = (obstacle.maxX - obstacle.minX) / 2;
  const boxHz = (obstacle.maxZ - obstacle.minZ) / 2;
  const dx = centre[0] - boxCx, dz = centre[2] - boxCz;
  // Two world axes, followed by the vehicle's local long and lateral axes.
  const separating =
    Math.abs(dx) > halfX * Math.abs(c) + halfZ * Math.abs(s) + boxHx ||
    Math.abs(dz) > halfX * Math.abs(s) + halfZ * Math.abs(c) + boxHz ||
    Math.abs(dx * c - dz * s) >
      halfX + boxHx * Math.abs(c) + boxHz * Math.abs(s) ||
    Math.abs(dx * s + dz * c) >
      halfZ + boxHx * Math.abs(s) + boxHz * Math.abs(c);
  return !separating;
}

export function clearanceToBox(x: number, z: number, box: BoundsXZ): number {
  const dx = Math.max(box.minX - x, 0, x - box.maxX);
  const dz = Math.max(box.minZ - z, 0, z - box.maxZ);
  if (dx === 0 && dz === 0)
    return -Math.min(x - box.minX, box.maxX - x, z - box.minZ, box.maxZ - z);
  return Math.hypot(dx, dz);
}
export function boundsXZ(position: MachinePoint, size: MachinePoint, yaw = 0, margin = 0): BoundsXZ {
  const hx = Math.abs(size[0]) / 2, hz = Math.abs(size[2]) / 2;
  const x = Math.abs(Math.cos(yaw)) * hx + Math.abs(Math.sin(yaw)) * hz + margin;
  const z = Math.abs(Math.sin(yaw)) * hx + Math.abs(Math.cos(yaw)) * hz + margin;
  return { minX: position[0] - x, maxX: position[0] + x,
    minZ: position[2] - z, maxZ: position[2] + z };
}
/**
 * Search a stable heading ONCE per pulse, including track perimeter and approach corridor.
 * No runtime teleporting; if all headings are blocked, callers omit the tracked chassis.
 */
export function planRig(
  type: RigType, target: MachinePoint, preferredYaw: number,
  obstacles: readonly BoundsXZ[], sampleGround: GroundQuery, buildingHeight?: number,
): RigPlan {
  const scale = machineScale(buildingHeight);
  let best: RigPlan | undefined;
  for (let i = 0; i < 16; ++i) {
    const offset = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 8;
    const yaw = preferredYaw + offset;
    const supports: MachinePoint[] = [];
    let clearance = Number.POSITIVE_INFINITY;
    let highest = -Infinity, lowest = Infinity;
    for (const [x, z, radius] of FOOTPRINTS[type]) {
      const p = rotateLocal(target, yaw, x * scale, z * scale);
      const height = sampleGround(p[0], p[2]);
      highest = Math.max(highest, height);
      lowest = Math.min(lowest, height);
      supports.push([p[0], height, p[2]]);
      for (const box of obstacles) clearance = Math.min(clearance,
        clearanceToBox(p[0], p[2], box) - (radius * scale + .15));
    }
    // Validate the crane's swept ball corridor as well as its parked tracks.
    // Corridor points are not ground supports (a hill along the swing path
    // must not cause the chassis to float).
    if (type === "crane") {
      for (const localX of [1.5, 3, 4.8, 6.7, 9.1, 10.6]) {
        const p = rotateLocal(target, yaw, localX * scale, 0);
        for (const box of obstacles) {
          // Our target structure is intentionally struck by the ball. Its
          // parts block the parked tracks, not the active swing corridor.
          // Independent scene props/buildings must remain out of the swing.
          if (box.source === "target") continue;
          clearance = Math.min(clearance, clearanceToBox(p[0], p[2], box) - (.83 * scale + .1));
        }
      }
    }
    // Support dots can miss a thin facade running through the middle of a chassis.
    // Keep the whole rigid body outside BOTH target and neighboring buildings.
    for (const obstacle of obstacles) {
      if (chassisOverlapsBox(type, target, yaw, scale, obstacle))
        clearance = Math.min(clearance, -.01);
    }
    // Avoid grossly uneven ground; this is a rigid tracked chassis, not a legged walker.
    if (highest - lowest > .45 * scale) clearance = Math.min(clearance, -.5);
    const plan = { yaw, scale, groundY: highest, safe: clearance >= 0, clearance, supports };
    if (plan.safe) return plan;
    if (!best || plan.clearance > best.clearance) best = plan;
  }
  return best!;
}

/** Legacy terrain and configured EnvironmentGround are both level box colliders. */
export function planarGround(height = 0): GroundQuery {
  const ground = Number.isFinite(height) ? height : 0;
  return () => ground;
}
