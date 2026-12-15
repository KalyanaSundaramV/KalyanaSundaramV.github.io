/**
 * W03-HF01 — presentation-only machinery state.
 *
 * A positive action pulse must be observed in the current scene/tool/reset
 * session before the scene may render an active machine. No scheduling, physics,
 * fracture or clock advancement occurs here.
 */
import { MACHINE_DURATIONS, type MachineTimeline } from "./kinematics";
import type { M3ToolId } from "../../m3/assets/types";

export type MachineAction = {
  tool: M3ToolId;
  pulse: number;
  sceneId: string;
  resetToken?: number;
};

function sameContext(a: MachineAction, b: MachineAction) {
  return a.tool === b.tool && a.sceneId === b.sceneId &&
    a.resetToken === b.resetToken;
}
function positivePulse(pulse: number) {
  return Number.isFinite(pulse) && pulse > 0;
}

/**
 * React's machinery actor may mount at pulse 0, or during a running session.
 * On initial mount positive integer pulses are NOT proof of a newly accepted
 * Use action. The legacy gas-leak blast mounts only on activation with a
 * unique fractional positive pulse; it is explicitly opted in by the adapter.
 */
export class MachineActivationGate {
  private previous: MachineAction;
  private activePulse: number | null;

  constructor(initial: MachineAction, allowInitialPositivePulse = false) {
    this.previous = { ...initial };
    this.activePulse = allowInitialPositivePulse && positivePulse(initial.pulse)
      ? initial.pulse : null;
  }

  observe(next: MachineAction): boolean {
    if (!sameContext(next, this.previous)) {
      this.previous = { ...next };
      this.activePulse = null;
      return false;
    }
    if (!positivePulse(next.pulse) || !Number.isFinite(this.previous.pulse) ||
        next.pulse < this.previous.pulse) {
      this.activePulse = null;
    } else if (next.pulse > this.previous.pulse) {
      this.activePulse = next.pulse;
    }
    this.previous = { ...next };
    return this.isArmed;
  }

  get isArmed() {
    return this.activePulse !== null &&
      this.activePulse === this.previous.pulse &&
      positivePulse(this.previous.pulse);
  }
}

/** Enough post-impact time to show retraction, then park the entire rig offstage. */
export const MACHINE_RECOVERY_SECONDS: Readonly<Record<M3ToolId, number>> = {
  hammer: .32,
  "wrecking-ball": 1.05,
  dynamite: .32,
  crusher: 1.85,
  plasma: .32,
};

export class MachineVisualLifecycle {
  static visible(tool: M3ToolId, timeline: Pick<MachineTimeline, "elapsed" | "impactedAt">,
    armed: boolean, rigSafe = true): boolean {
    if (!armed || !rigSafe) return false;
    if (timeline.impactedAt === null)
      return timeline.elapsed < MACHINE_DURATIONS[tool];
    return timeline.elapsed - timeline.impactedAt < MACHINE_RECOVERY_SECONDS[tool];
  }

  /** Dynamite itself never persists as a red charge after detonation. */
  static chargeVisible(tool: M3ToolId, timeline: Pick<MachineTimeline, "elapsed" | "impactedAt">,
    armed: boolean, rigSafe = true): boolean {
    return tool === "dynamite" &&
      timeline.impactedAt === null &&
      MachineVisualLifecycle.visible(tool, timeline, armed, rigSafe);
  }
}
