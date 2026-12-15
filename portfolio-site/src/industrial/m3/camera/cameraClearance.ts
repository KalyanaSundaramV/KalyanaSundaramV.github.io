/** Bounded camera sweep; tests every intermediate point before moving.
 * No physics steps, scene traversal or collision-body creation. */
export type ClearancePoint = { x: number; y: number; z: number };
export const CAMERA_SWEEP_STEP = 0.12;
export const CAMERA_SWEEP_MAX_STEPS = 20;
const _candidate: ClearancePoint = { x: 0, y: 0, z: 0 };

export function sweepCamera(
  from: ClearancePoint, to: ClearancePoint, out: ClearancePoint,
  blocked: (point: ClearancePoint) => boolean,
): boolean {
  const x = from.x, y = from.y, z = from.z;
  const dx = to.x - x, dy = to.y - y, dz = to.z - z;
  const distance = Math.hypot(dx, dy, dz);
  out.x = x; out.y = y; out.z = z;
  if (!Number.isFinite(distance)) return false;
  const segments = Math.max(1, Math.ceil(distance / CAMERA_SWEEP_STEP));
  const limit = Math.min(segments, CAMERA_SWEEP_MAX_STEPS);
  for (let i = 1; i <= limit; i++) {
    const t = i / segments;
    _candidate.x = x + dx * t;
    _candidate.y = y + dy * t;
    _candidate.z = z + dz * t;
    if (blocked(_candidate)) return false;
    out.x = _candidate.x; out.y = _candidate.y; out.z = _candidate.z;
  }
  return segments <= limit;
}
