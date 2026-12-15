import { Vector3 } from "three";
import type { CameraEffectEvent, CameraPoint, CameraPresetId } from "./types";
import { clamp, dampFactor } from "./math";

type ActiveFollow = {
  type: CameraEffectEvent["type"];
  point: CameraPoint;
  samplePosition?: () => CameraPoint | null;
  started: number;
  until: number;
  weight: number;
};

/**
 * CameraDirector coordinates subtle, temporary cinematic framing and bounded shake envelopes.
 * User manual input always takes absolute priority and immediately interrupts director actions.
 * Cinematic framing is non-destructive and computed as a temporary additive target offset.
 */
export class CameraDirector {
  private follow: ActiveFollow | null = null;
  private currentOffset = new Vector3();
  private targetOffset = new Vector3();
  private impulse = 0;
  private phase = 0;
  private preset: CameraPresetId = "hero";

  setPreset(preset: CameraPresetId) {
    this.preset = preset;
    this.interrupt();
  }

  interrupt() {
    this.follow = null;
    this.currentOffset.set(0, 0, 0);
    this.targetOffset.set(0, 0, 0);
  }

  clear() {
    this.follow = null;
    this.currentOffset.set(0, 0, 0);
    this.targetOffset.set(0, 0, 0);
    this.impulse = 0;
    this.phase = 0;
  }

  event(event: CameraEffectEvent, nowMs: number) {
    const amount = clamp(event.magnitude ?? 0.55, 0, 1);
    const weight = {
      impact: 0.28,
      "collapse-start": 0.40,
      "major-fragment-fall": 0.48,
      "collapse-complete": 0.15,
    }[event.type];
    // Decaying shake impulse with conservative ceiling
    this.impulse = Math.min(0.85, this.impulse + amount * weight);

    if (event.type === "collapse-complete") {
      this.interrupt();
      return;
    }

    // Set up subtle, temporary destruction framing
    const duration = event.type === "impact" ? 1600
      : event.type === "collapse-start" ? 2200
      : 1900;

    const followWeight = event.type === "impact" ? 0.30
      : event.type === "collapse-start" ? 0.36
      : 0.28;

    this.follow = {
      type: event.type,
      point: event.point,
      samplePosition: (event as { samplePosition?: () => CameraPoint | null }).samplePosition,
      started: nowMs,
      until: nowMs + clamp(
        (event as { durationMs?: number }).durationMs ?? duration,
        400,
        3200,
      ),
      weight: followWeight * (this.preset === "destruction-follow" ? 1.35 : 1.0),
    };
  }

  /**
   * Evaluates temporary cinematic target offset relative to baseTarget.
   * Smoothly interpolates and decays to zero when done or interrupted.
   */
  updateOffset(baseTarget: Vector3, nowMs: number, dt: number): Vector3 {
    if (this.follow) {
      if (nowMs >= this.follow.until) {
        this.follow = null;
        this.targetOffset.set(0, 0, 0);
      } else {
        let p = this.follow.point;
        if (this.follow.samplePosition) {
          const sampled = this.follow.samplePosition();
          if (sampled && sampled.every(Number.isFinite)) p = sampled;
        }
        // Subtle offset: fraction of vector from baseTarget to destruction event
        const dx = (p[0] - baseTarget.x) * this.follow.weight;
        const dy = (p[1] - baseTarget.y) * (this.follow.weight * 0.65);
        const dz = (p[2] - baseTarget.z) * this.follow.weight;
        // Bounded max displacement so it never jerks away from the building
        const maxDisp = 5.5;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > maxDisp) {
          const s = maxDisp / dist;
          this.targetOffset.set(dx * s, dy * s, dz * s);
        } else {
          this.targetOffset.set(dx, dy, dz);
        }
      }
    } else {
      this.targetOffset.set(0, 0, 0);
    }

    // Smooth critically-damped lerp
    const gain = dampFactor(dt, this.follow ? 4.5 : 3.4);
    this.currentOffset.lerp(this.targetOffset, gain);
    if (this.currentOffset.lengthSq() < 1e-5) this.currentOffset.set(0, 0, 0);
    return this.currentOffset;
  }

  /** Backwards compatibility helper for existing point queries. */
  followPoint(nowMs: number): CameraPoint | null {
    const follow = this.follow;
    if (!follow || nowMs >= follow.until) {
      this.follow = null;
      return null;
    }
    if (follow.samplePosition) {
      const sampled = follow.samplePosition();
      if (sampled && sampled.every(Number.isFinite)) return sampled;
    }
    return follow.point;
  }

  get following(): boolean {
    return this.follow !== null || this.currentOffset.lengthSq() > 1e-4;
  }

  shake(dt: number, intensity: number, reducedMotion: boolean): readonly [number, number] {
    const step = clamp(dt, 0, 0.25);
    this.impulse *= Math.exp(-step * 6.2);
    if (this.impulse < 0.001) this.impulse = 0;
    this.phase += step * 42;
    if (reducedMotion || intensity <= 0) return [0, 0];
    const amplitude = this.impulse * clamp(intensity, 0, 1.5) * 0.11;
    return [
      Math.sin(this.phase * 1.15) * amplitude,
      Math.cos(this.phase * 0.85) * amplitude * 0.55,
    ];
  }
}
