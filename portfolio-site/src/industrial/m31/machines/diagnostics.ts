/**
 * W03-P01 — opt-in, visual-only contact diagnostics.
 *
 * These are geometric estimates of the currently drawn tool, NOT measured
 * physics intersections and NOT a source of damage, impulses, or fracture.
 * In particular, no target-surface normal is available in M31_IMPACT_EVENT.
 */
import { M31_DAMAGE_SECONDS, cranePose, crusherPose, hammerTipDistance, plasmaReach } from "./kinematics";
import type { BallPose, MachinePhase } from "./kinematics";
import type { GroundQuery, MachinePoint } from "./types";
import type { M3ToolId } from "../../m3/assets/types";

export const W03_DIAGNOSTIC_EVENT = "w03:contact-diagnostic" as const;
export const W03_DIAGNOSTIC_BUFFER_LIMIT = 100;

export interface ContactContext {
  tool: M3ToolId;
  target: MachinePoint;
  yaw: number;
  scale: number;
  groundY: number;
}

export interface VisualContactEstimate {
  /** World-space point on/near the drawn tool, in metres. Never a collider hit. */
  point: MachinePoint;
  /** Outward tool proxy normal, or beam direction; NOT the target surface normal. */
  toolNormal: MachinePoint | null;
  method: "sphere-nearest-surface" | "crusher-tooth-edge" | "hammer-chisel-tip"
    | "plasma-beam-front" | "dynamite-charge-base";
  terrainClamped: boolean | null;
}

export interface ContactDiagnosticRecord {
  schemaVersion: 1;
  diagnosticId: string;
  status: "awaiting-visual-frame" | "measured" | "visual-unavailable";
  sceneId: string;
  tool: M3ToolId;
  strikeId: number;
  /** Snapshot at animation/rig re-park; not necessarily latest hovered target. */
  expectedTargetWorld: MachinePoint;
  /** Point in the authoritative m31:tool-impact event; this is what fracture uses. */
  scheduledDamageWorld: MachinePoint;
  targetVsDamageErrorMeters: number;
  /** Analytic pose at event time BEFORE the impact latch; not the last rendered frame. */
  preEventEstimatedVisualWorld: MachinePoint | null;
  preEventPositionErrorMeters: number | null;
  /** Proxy from the first post-event R3F update, after the actual visual pose is set. */
  visualContactWorld: MachinePoint | null;
  positionErrorMeters: number | null;
  contactMethod: VisualContactEstimate["method"] | null;
  toolProxyNormalWorld: MachinePoint | null;
  /** M3.1 event provides no surface normal or collider hit. */
  targetSurfaceNormalWorld: null;
  normalSource: "tool-geometry-proxy" | "unavailable";
  rigSafe: boolean;
  terrainClamped: boolean | null;
  /** Animation plan, not a timestamp provided by the damage scheduler. */
  expectedDamageSimulationMs: number;
  /** Local visual timeline at receipt of the authoritative damage event. */
  damageEventSimulationMs: number;
  firstVisualFrameSimulationMs: number | null;
  damageEventTimingErrorMs: number;
  visualTimingErrorMs: number | null;
  /** Monotonic browser time (performance.now), not wall clock UTC. */
  damageEventMonotonicMs: number;
  firstVisualFrameMonotonicMs: number | null;
  visualAfterDamageWallMs: number | null;
  unavailableReason: "rig-hidden" | "visual-not-rendered" | null;
}

/** In-memory ring only; replaces the pending snapshot with the completed sample. */
export function upsertContactDiagnostic(
  records: ContactDiagnosticRecord[], record: ContactDiagnosticRecord,
  limit = W03_DIAGNOSTIC_BUFFER_LIMIT,
): void {
  const index = records.findIndex(item => item.diagnosticId === record.diagnosticId);
  if (index >= 0) records[index] = record;
  else {
    records.push(record);
    const max = Math.max(1, limit);
    if (records.length > max) records.splice(0, records.length - max);
  }
}

const distance = (a: MachinePoint, b: MachinePoint) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const copyPoint = (p: MachinePoint): MachinePoint => [p[0], p[1], p[2]];

/** Uses exactly Three.js's Y-axis rotation convention. */
function worldPoint(c: ContactContext, p: MachinePoint, baseY: number): MachinePoint {
  const cos = Math.cos(c.yaw), sin = Math.sin(c.yaw);
  return [
    c.target[0] + c.scale * (p[0] * cos + p[2] * sin),
    baseY + c.scale * p[1],
    c.target[2] + c.scale * (-p[0] * sin + p[2] * cos),
  ];
}
function outward(c: ContactContext): MachinePoint {
  return [-Math.cos(c.yaw), 0, Math.sin(c.yaw)];
}

/** Derive a point on the visible sphere facing the target, not the ball centre. */
export function craneContact(c: ContactContext, pose: BallPose): VisualContactEstimate {
  const center = worldPoint(c, pose.ball, c.groundY);
  const dx = c.target[0] - center[0];
  const dy = c.target[1] - center[1];
  const dz = c.target[2] - center[2];
  const magnitude = Math.hypot(dx, dy, dz);
  const normal: MachinePoint = magnitude > 1e-8
    ? [dx / magnitude, dy / magnitude, dz / magnitude] : outward(c);
  const radius = pose.radius * c.scale;
  return {
    point: [center[0] + radius * normal[0],
      center[1] + radius * normal[1], center[2] + radius * normal[2]],
    toolNormal: normal,
    method: "sphere-nearest-surface",
    terrainClamped: pose.clampedByTerrain,
  };
}

/** Midpoint of the leading faces of the two symmetric silver jaw teeth. */
export function crusherContact(
  c: ContactContext, pose: ReturnType<typeof crusherPose>,
): VisualContactEstimate {
  const toothX = pose.x - .14 - .8 * Math.cos(pose.jawGap) - .08 * Math.sin(pose.jawGap);
  return {
    point: worldPoint(c, [toothX, pose.cutY, 0], c.groundY),
    toolNormal: outward(c),
    method: "crusher-tooth-edge",
    terrainClamped: null,
  };
}

/** Read from the same stroke/beam functions that animate the rendered primitives. */
export function smallToolContact(c: ContactContext, phase: MachinePhase): VisualContactEstimate {
  let local: MachinePoint;
  let method: VisualContactEstimate["method"];
  let normal: MachinePoint | null = outward(c);
  switch (c.tool) {
    case "hammer":
      local = [hammerTipDistance(phase), 0, 0]; method = "hammer-chisel-tip"; break;
    case "plasma":
      local = [5.7 * (1 - plasmaReach(phase)), 0, 0];
      method = "plasma-beam-front"; break;
    case "dynamite": {
      const offset = Math.max(0, (c.groundY + .39 * c.scale - c.target[1]) / c.scale);
      local = [0, offset - .39, 0]; method = "dynamite-charge-base";
      // Charge has no contact manifold or directional surface normal.
      normal = null;
      break;
    }
    default:
      throw new Error(`Tool ${c.tool} is not a small-tool visual`);
  }
  return {
    point: worldPoint(c, local, c.target[1]),
    toolNormal: normal,
    method, terrainClamped: null,
  };
}

/** Event-time estimate; the visual-frame measurement reuses the frame's own pose. */
export function estimateContact(
  c: ContactContext, phase: MachinePhase, ground: GroundQuery,
): VisualContactEstimate {
  switch (c.tool) {
    case "wrecking-ball":
      return craneContact(c, cranePose(c.target, c.groundY, c.scale, c.yaw, ground, phase));
    case "crusher":
      return crusherContact(c, crusherPose(phase, c.target[1], c.groundY, c.scale));
    default:
      return smallToolContact(c, phase);
  }
}

export function beginContactDiagnostic(args: {
  diagnosticId: string;
  sceneId: string;
  tool: M3ToolId;
  strikeId: number;
  expectedTargetWorld: MachinePoint;
  scheduledDamageWorld: MachinePoint;
  preEventEstimate: VisualContactEstimate | null;
  rigSafe: boolean;
  damageEventSimulationMs: number;
  damageEventMonotonicMs: number;
}): ContactDiagnosticRecord {
  const expectedDamageSimulationMs = M31_DAMAGE_SECONDS[args.tool] * 1000;
  const scheduledDamageWorld = copyPoint(args.scheduledDamageWorld);
  return {
    schemaVersion: 1,
    diagnosticId: args.diagnosticId, status: "awaiting-visual-frame",
    sceneId: args.sceneId, tool: args.tool, strikeId: args.strikeId,
    expectedTargetWorld: copyPoint(args.expectedTargetWorld),
    scheduledDamageWorld,
    targetVsDamageErrorMeters: distance(args.expectedTargetWorld, scheduledDamageWorld),
    preEventEstimatedVisualWorld: args.preEventEstimate ? copyPoint(args.preEventEstimate.point) : null,
    preEventPositionErrorMeters: args.preEventEstimate
      ? distance(scheduledDamageWorld, args.preEventEstimate.point) : null,
    visualContactWorld: null, positionErrorMeters: null, contactMethod: null,
    toolProxyNormalWorld: null, targetSurfaceNormalWorld: null, normalSource: "unavailable",
    rigSafe: args.rigSafe, terrainClamped: null,
    expectedDamageSimulationMs,
    damageEventSimulationMs: args.damageEventSimulationMs,
    firstVisualFrameSimulationMs: null,
    damageEventTimingErrorMs: args.damageEventSimulationMs - expectedDamageSimulationMs,
    visualTimingErrorMs: null,
    damageEventMonotonicMs: args.damageEventMonotonicMs,
    firstVisualFrameMonotonicMs: null, visualAfterDamageWallMs: null,
    unavailableReason: null,
  };
}

export function completeContactDiagnostic(
  pending: ContactDiagnosticRecord, estimate: VisualContactEstimate | null,
  firstVisualFrameSimulationMs: number,
  firstVisualFrameMonotonicMs: number,
  unavailableReason: ContactDiagnosticRecord["unavailableReason"] = null,
): ContactDiagnosticRecord {
  if (pending.status !== "awaiting-visual-frame") return pending;
  if (!estimate) return {
    ...pending, status: "visual-unavailable",
    unavailableReason: unavailableReason ?? "visual-not-rendered",
  };
  return {
    ...pending, status: "measured",
    visualContactWorld: copyPoint(estimate.point),
    positionErrorMeters: distance(pending.scheduledDamageWorld, estimate.point),
    contactMethod: estimate.method,
    toolProxyNormalWorld: estimate.toolNormal ? copyPoint(estimate.toolNormal) : null,
    normalSource: estimate.toolNormal ? "tool-geometry-proxy" : "unavailable",
    terrainClamped: estimate.terrainClamped,
    firstVisualFrameSimulationMs,
    visualTimingErrorMs: firstVisualFrameSimulationMs - pending.expectedDamageSimulationMs,
    firstVisualFrameMonotonicMs,
    visualAfterDamageWallMs: firstVisualFrameMonotonicMs - pending.damageEventMonotonicMs,
  };
}
