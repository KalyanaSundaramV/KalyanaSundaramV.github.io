import type { DebrisDescriptor, FractureMaterial, ToolId, Vec3 } from "./types";

export const MAX_ADMISSIONS_PER_FRAME = 8;
export const MAX_ADMISSION_CHECKS_PER_FRAME = 16;
export const MAX_ADMISSION_WAIT_SECONDS = 0.30;
export const VISUAL_GRAVITY = 12;

/** Initial velocity only. Never clamp a body after gravity or contact accelerates it. */
export function toolFragmentVelocity(
  direction: Vec3, size: number, material: FractureMaterial,
  mode: "blast" | "impact" | "gravity", tool?: ToolId,
): Vec3 {
  if (mode === "gravity" || tool === "plasma") return [0, 0, 0];
  const length = Math.hypot(...direction);
  if (!Number.isFinite(length) || length < 1e-6) return [0, 0, 0];
  const root = Number.isFinite(size) ? Math.max(0.12, size) : 1;
  const materialFactor = material === "steel" || material === "stone" ? 0.72
    : material === "concrete" || material === "reinforced-concrete" ? 0.82 : 1;
  const cap = mode === "blast" ? 2.7 : tool === "hammer" ? 0.70
    : tool === "crusher" ? 0.32 : 1.45;
  const energy = mode === "blast" ? 1.35 : tool === "crusher" ? 0.13
    : tool === "hammer" ? 0.35 : 0.8;
  const speed = Math.min(cap, energy / root) * materialFactor;
  // Non-explosive tools cannot impart a large artificial upward kick.
  return [direction[0] / length * speed,
    direction[1] / length * speed * (mode === "blast" ? 1 : 0.35),
    direction[2] / length * speed];
}

/** Same trajectory for a pending chip and its visual-only fallback. */
export function fragmentFlightPose(
  position: Vec3, size: Vec3, velocity: Vec3, elapsed: number,
): { position: Vec3; velocity: Vec3; landed: boolean } {
  const floor = Math.max(size[1] * 0.35, 0.035);
  const startY = Math.max(floor, position[1]);
  const fallTime = (velocity[1] + Math.sqrt(velocity[1] ** 2 +
    2 * VISUAL_GRAVITY * (startY - floor))) / VISUAL_GRAVITY;
  const time = Math.min(Math.max(0, elapsed), Math.max(0, fallTime));
  const landed = elapsed >= fallTime;
  return {
    position: [position[0] + velocity[0] * time,
      Math.max(floor, startY + velocity[1] * time - VISUAL_GRAVITY * time * time / 2),
      position[2] + velocity[2] * time],
    velocity: landed ? [0, 0, 0] : [velocity[0], velocity[1] - VISUAL_GRAVITY * time, velocity[2]],
    landed,
  };
}

/** Cheap conservative broad-phase for chips admitted in the same render tick. */
export function fragmentsOverlap(a: DebrisDescriptor, b: DebrisDescriptor): boolean {
  if (a.spawnRadius === undefined || b.spawnRadius === undefined) return false;
  const r = a.spawnRadius + b.spawnRadius;
  const dx = a.position[0] - b.position[0], dy = a.position[1] - b.position[1],
    dz = a.position[2] - b.position[2];
  return dx * dx + dy * dy + dz * dz < r * r;
}
