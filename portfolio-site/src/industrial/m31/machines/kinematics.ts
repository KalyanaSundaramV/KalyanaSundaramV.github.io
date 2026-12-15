import type { GroundQuery, MachinePoint } from "./types";
import { rotateLocal } from "./placement";

export const M31_DAMAGE_SECONDS = {
  hammer: .42, "wrecking-ball": .68, dynamite: .52,
  crusher: .98, plasma: .34,
} as const;
// Source: BuildingAssembly impactDelays + 260ms, except plasma +150ms.
// These are animation planning timestamps only; gameplay emits the authoritative event.
export const MACHINE_DURATIONS = {
  hammer: 1.35, "wrecking-ball": 2.4, dynamite: 1.35,
  crusher: 2.8, plasma: 1.25,
} as const;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
export const CRANE = { tipX: 5.8, tipHeight: 6.2, radius: .82 } as const;

export interface MachinePhase {
  elapsed: number; expected: number;
  approach: number; recovery: number;
  impacted: boolean;
}
/** One latch per pulse; never emits damage or creates physics bodies. */
export class MachineTimeline {
  readonly tool: keyof typeof M31_DAMAGE_SECONDS;
  readonly pulse: number;
  elapsed = 0;
  impactedAt: number | null = null;
  constructor(tool: keyof typeof M31_DAMAGE_SECONDS, pulse: number) {
    this.tool = tool; this.pulse = pulse;
  }
  tick(dt: number, speed: number) {
    this.elapsed += Math.min(.1, Math.max(0, dt)) * Math.max(0, speed);
  }
  notifyImpact(pulse: number, tool: string): boolean {
    if (this.pulse !== pulse || this.tool !== tool || this.impactedAt !== null) return false;
    this.impactedAt = this.elapsed; return true;
  }
  get phase(): MachinePhase {
    const expected = M31_DAMAGE_SECONDS[this.tool];
    // Hold just shy of contact until BuildingAssembly actually applies the strike.
    const approach = this.impactedAt === null
      ? Math.min(.995, this.elapsed / expected) : 1;
    return { elapsed: this.elapsed, expected, approach,
      impacted: this.impactedAt !== null,
      recovery: this.impactedAt === null ? 0 : Math.max(0, this.elapsed - this.impactedAt) };
  }
  get visible() {
    return this.pulse === 0 || this.elapsed < MACHINE_DURATIONS[this.tool] ||
      (this.impactedAt !== null && this.elapsed - this.impactedAt < 3.5);
  }
}
export interface BallPose {
  tip: MachinePoint; ball: MachinePoint; radius: number; cableLength: number;
  contact: MachinePoint; angle: number; clampedByTerrain: boolean;
}
/**
 * Pendulum with a telescoping winch (stable hybrid, zero extra Rapier bodies).
 * Cable NEVER detaches from ball; cable may retract when an arc would clip terrain.
 * Coordinates here are rig-local, before the root's world scale transform.
 */
export function cranePose(
  target: MachinePoint, groundY: number, scale: number, yaw: number,
  groundAt: GroundQuery, phase: MachinePhase,
): BallPose {
  const s = Math.max(.1, scale);
  const radiusW = CRANE.radius * s;
  const clearance = .045 * s;
  const surface = Math.max(groundAt(target[0], target[2]), groundY - 0.15);
  const centreMinY = surface + radiusW + clearance;
  const contactY = Math.max(target[1], centreMinY);
  const vertical = Math.max(0, Math.min(radiusW, contactY - target[1]));
  const contactX = Math.sqrt(Math.max(0, radiusW ** 2 - vertical ** 2)) / s;
  const tipHeight = (Math.max(target[1], surface) - groundY) / s + CRANE.tipHeight;
  const tip: MachinePoint = [CRANE.tipX, tipHeight, 0];
  const targetLocalY = (contactY - groundY) / s;
  const dx = tip[0] - contactX, dy = tip[1] - targetLocalY;
  const naturalLength = Math.hypot(dx, dy);
  const angleHit = Math.atan2(-dx, dy);
  let angle: number;
  if (phase.impacted) {
    angle = angleHit + (.12 - angleHit) * smooth(phase.recovery / .88);
  } else {
    const u = phase.approach;
    angle = u < .18 ? .42 + .16 * smooth(u / .18)
      : .58 + (angleHit - .58) * (1 - (1 - smooth((u - .18) / .82)) ** 2);
  }
  const cos = Math.max(.12, Math.cos(angle));
  let cableLength = naturalLength;
  // Iterative conservative winch: a retracting ball can enter a higher
  // terrain sample, so checking only the original ball position is unsafe.
  for (let attempt = 0; attempt < 4; attempt++) {
    const projectedX = tip[0] + cableLength * Math.sin(angle);
    const probe = rotateLocal(target, yaw, projectedX * s, 0);
    const terrain = Math.max(groundAt(probe[0], probe[2]), surface - .4);
    const minCentreLocalY = (terrain + radiusW + clearance - groundY) / s;
    const maximumCable = Math.max(.05, (tip[1] - minCentreLocalY) / cos);
    cableLength = Math.min(cableLength, maximumCable);
  }
  return {
    tip,
    ball: [tip[0] + cableLength * Math.sin(angle), tip[1] - cableLength * Math.cos(angle), 0],
    radius: CRANE.radius,
    cableLength,
    contact: [contactX, targetLocalY, 0],
    angle, clampedByTerrain: cableLength + 1e-4 < naturalLength,
  };
}
export function crusherPose(phase: MachinePhase, targetY: number, groundY: number, scale: number) {
  const s = Math.max(.1, scale);
  const cutY = (Math.max(targetY, groundY + .74 * s) - groundY) / s;
  const x = phase.impacted
    ? .82 + (5.15 - .82) * smooth(phase.recovery / 1.75)
    : 5.15 + (.82 - 5.15) * smooth(phase.approach);
  const jawGap = phase.impacted
    ? .065 + (.51 - .065) * smooth(Math.max(0, phase.recovery - .4) / .7)
    : .51 - (.51 - .065) * smooth(Math.max(0, phase.approach - .7) / .3);
  const extension = (5.15 - x) / 4.33;
  return { x, cutY, jawGap, elbow: [4.8 - extension, 3.15 + .8 * extension, 0] as MachinePoint,
    wrist: [x + .28, cutY + .23, 0] as MachinePoint };
}
export function hammerTipDistance(phase: MachinePhase) {
  return phase.impacted
    ? .32 * smooth(phase.recovery / .24)
    : .32 * (1 - smooth(Math.max(0, phase.approach - .36) / .64));
}
export function plasmaReach(phase: MachinePhase) {
  return phase.impacted ? 1 - smooth(phase.recovery / .24) : smooth(phase.approach);
}
