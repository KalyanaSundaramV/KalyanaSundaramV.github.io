import type { EnvironmentProp, Vec3 } from "@/lib/destruction";

export interface ContinuousPoseInput {
  kind: EnvironmentProp["kind"];
  axis: "x" | "z";
  direction: 1 | -1;
  origin: number;
  basePosition: Vec3;
  distance: number;
  speed: number;
  travelTime: number;
  phaseSeed: number;
}

export interface ContinuousPoseResult {
  x: number;
  z: number;
  yaw: number;
  /** 0..1 visibility factor near offscreen wrap bounds for vehicles/trains; always 1 for pedestrians/animals. */
  edgeScale: number;
  /** Signed travel direction (+1 or -1) along the corridor axis. */
  headingSign: 1 | -1;
}

const SPEED_SCALE: Partial<Record<EnvironmentProp["kind"], number>> = {
  vehicle: 0.1,
  pedestrian: 0.18,
  animal: 0.16,
  train: 0.03,
};

/**
 * Computes continuous, non-teleporting motion for non-Industrial agents.
 * - Pedestrians & animals use smooth ping-pong turnaround motion along their
 *   authored sidewalk/plaza corridor (never snapping across the route).
 * - Vehicles & trains traverse full extended road/rail corridors and wrap
 *   strictly at the outer offscreen/fogged endpoints with smooth edge fade.
 */
export function computeContinuousAgentPose(input: ContinuousPoseInput): ContinuousPoseResult {
  const { kind, axis, direction, origin, basePosition, distance, speed, travelTime, phaseSeed } = input;
  const speedScale = SPEED_SCALE[kind] ?? 0.1;
  const lane =
    direction *
    (kind === "vehicle"
      ? 0.76
      : kind === "pedestrian" || kind === "animal"
        ? 0.22
        : 0);

  let offset = 0;
  let headingSign: 1 | -1 = direction;
  let edgeScale = 1;

  if (kind === "pedestrian" || kind === "animal") {
    // Ping-pong triangle wave over [0, 2): 0->1 forward, 1->2 backward.
    // Apply gentle cosine ease near turnaround endpoints so turns look natural.
    const rawCycle = travelTime * speed * speedScale + phaseSeed * 2;
    const mod = ((rawCycle % 2) + 2) % 2;
    const forward = mod < 1;
    const u = forward ? mod : 2 - mod;
    const smoothU = 0.5 - 0.5 * Math.cos(Math.PI * u);
    offset = (smoothU * 2 - 1) * distance * direction;
    headingSign = (forward ? direction : -direction) as 1 | -1;
    edgeScale = 1;
  } else {
    // Continuous road/rail traversal; wrap strictly at extended outer endpoints.
    const rawCycle = travelTime * speed * speedScale + phaseSeed;
    const phase = rawCycle - Math.floor(rawCycle);
    offset = (phase * 2 - 1) * distance * direction;
    headingSign = direction;
    // Smoothly fade/scale only in the outermost 6% of an extended route (in distant fog)
    // so vehicles/trains never pop visibly mid-frame.
    const edgeMargin = Math.min(0.06, 3.2 / Math.max(12, distance * 2));
    const edgeDist = Math.min(phase, 1 - phase);
    edgeScale = edgeDist < edgeMargin ? Math.max(0.001, edgeDist / edgeMargin) : 1;
  }

  let x = basePosition[0];
  let z = basePosition[2];
  let yaw = 0;

  if (axis === "x") {
    x = origin + offset;
    z = basePosition[2] + lane;
    yaw = headingSign > 0 ? 0 : Math.PI;
  } else {
    z = origin + offset;
    x = basePosition[0] + lane;
    yaw = headingSign > 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  return { x, z, yaw, edgeScale, headingSign };
}

/**
 * Clamps pedestrian danger retreat strictly along their safe sidewalk/plaza
 * corridor rather than pushing them radially into active vehicle lanes or tracks.
 */
export function computeCorridorRetreat(params: {
  x: number;
  z: number;
  origin: number;
  baseX: number;
  baseZ: number;
  axis: "x" | "z";
  distance: number;
  impactPoint: Vec3;
  reaction: number;
  fallbackSign: 1 | -1;
  maxRetreatMeters?: number;
  lateralSlack?: number;
}): { x: number; z: number; yaw: number } {
  const {
    x, z, origin, baseX, baseZ, axis, distance, impactPoint,
    reaction, fallbackSign, maxRetreatMeters = 4.2, lateralSlack = 0.45,
  } = params;
  const maxSpan = Math.max(0.4, distance);
  if (axis === "x") {
    const delta = x - impactPoint[0];
    const dir = Math.abs(delta) > 0.25 ? (Math.sign(delta) as 1 | -1) : fallbackSign;
    const clampedX = Math.max(origin - maxSpan, Math.min(origin + maxSpan, x + dir * maxRetreatMeters * reaction));
    const clampedZ = Math.max(baseZ - lateralSlack, Math.min(baseZ + lateralSlack, z));
    return { x: clampedX, z: clampedZ, yaw: dir > 0 ? 0 : Math.PI };
  }
  const delta = z - impactPoint[2];
  const dir = Math.abs(delta) > 0.25 ? (Math.sign(delta) as 1 | -1) : fallbackSign;
  const clampedZ = Math.max(origin - maxSpan, Math.min(origin + maxSpan, z + dir * maxRetreatMeters * reaction));
  const clampedX = Math.max(baseX - lateralSlack, Math.min(baseX + lateralSlack, x));
  return { x: clampedX, z: clampedZ, yaw: dir > 0 ? -Math.PI / 2 : Math.PI / 2 };
}
