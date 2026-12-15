import { Spherical, Vector3 } from "three";
import { clamp, clampFocus, dampFactor, lerpAngle, resolveObstructions } from "./math";
import type { CameraBounds, CameraObstacle, CameraZoomLimits } from "./types";

/** Stable, unshaken state. OrbitControls owns only the *intent* camera. */
export type CameraPose = {
  target: Vector3;
  azimuth: number;
  polar: number;
  distance: number;
  zoom: number;
};

export type CameraMotionConstraints = {
  bounds: CameraBounds;
  obstacles: readonly CameraObstacle[];
  limits: CameraZoomLimits;
  minPolar: number;
  maxPolar: number;
};

export type CameraFrame = {
  pose: CameraPose;
  position: Vector3;
};

export function clonePose(pose: CameraPose): CameraPose {
  return { ...pose, target: pose.target.clone() };
}

/**
 * Derive zoom limits respecting the configured preset range.
 * The user is allowed to zoom out to the full configured maximum distance,
 * while maintaining a sensible minimum distance to prevent clipping inside geometry.
 */
export function sceneZoomLimits(
  bounds: CameraBounds,
  aspect: number,
  requested: CameraZoomLimits,
): CameraZoomLimits {
  const w = Math.max(0.1, bounds.max[0] - bounds.min[0]);
  const d = Math.max(0.1, bounds.max[2] - bounds.min[2]);
  const minSafeRadius = Math.max(2.5, Math.hypot(w, d) * 0.28);
  const minDistance = Math.max(minSafeRadius, Math.min(requested.minDistance, 18));
  // Allow zooming out to the full requested maximum distance without arbitrary building clamp
  const maxDistance = Math.max(minDistance + 12, requested.maxDistance);
  const minOrthoZoom = Math.min(requested.minOrthoZoom, requested.maxOrthoZoom);
  const maxOrthoZoom = Math.max(requested.minOrthoZoom, requested.maxOrthoZoom);
  return { minDistance, maxDistance, minOrthoZoom, maxOrthoZoom };
}

export function sanitizePose(pose: CameraPose, c: CameraMotionConstraints): CameraPose {
  return {
    target: clampFocus(pose.target.clone(), c.bounds),
    azimuth: pose.azimuth,
    polar: clamp(pose.polar, c.minPolar, c.maxPolar),
    distance: clamp(pose.distance, c.limits.minDistance, c.limits.maxDistance),
    zoom: clamp(pose.zoom, c.limits.minOrthoZoom, c.limits.maxOrthoZoom),
  };
}

function positionFor(pose: CameraPose): Vector3 {
  return pose.target.clone().add(new Vector3().setFromSpherical(
    new Spherical(pose.distance, pose.polar, pose.azimuth),
  ));
}

// Integrate a capped first-order angular response exactly, so large preset
// changes stay smooth without making 30 Hz and 60 Hz follow different paths.
function dampAngle(current:number,target:number,dt:number):number {
  const error=lerpAngle(current,target,1)-current;
  const distance=Math.abs(error),speed=4,rate=7,threshold=speed/rate;
  const linearTime=Math.max(0,(distance-threshold)/speed);
  const remaining=dt<=linearTime ? distance-speed*dt :
    Math.min(distance,threshold)*Math.exp(-rate*(dt-linearTime));
  return current+Math.sign(error)*(distance-remaining);
}

/**
 * Single simulation of the displayed camera. Input, presets, follow and
 * collision are combined once, then the R3F camera is committed exactly once
 * by the caller. Shake is intentionally NOT included in the persistent pose.
 *
 * One-pole exponential smoothing has identical time constants at 30/60 FPS.
 * No timer, spring velocity, OrbitControls damping, or focus coroutine writes
 * the displayed camera behind this pipeline.
 */
export class CameraMotionPipeline {
  private desired: CameraPose;
  private shown: CameraPose;
  private safePosition: Vector3;
  private safeRadius: number;

  constructor(initial: CameraPose) {
    this.desired = clonePose(initial);
    this.shown = clonePose(initial);
    this.safePosition = positionFor(initial);
    this.safeRadius = this.safePosition.distanceTo(initial.target);
  }

  getIntent(): CameraPose { return clonePose(this.desired); }
  getDisplayed(): CameraPose { return clonePose(this.shown); }

  setIntent(pose: CameraPose): void {
    this.desired = clonePose(pose);
  }

  /** Retain the visible focal state while converting apparent projection size. */
  reproject(convert: (pose: CameraPose) => CameraPose): void {
    this.desired = clonePose(convert(this.desired));
    this.shown = clonePose(convert(this.shown));
    this.safePosition = positionFor(this.shown);
    this.safeRadius = this.safePosition.distanceTo(this.shown.target);
  }

  /** Used only for initial placement / reduced-motion preference. */
  snap(pose: CameraPose, c: CameraMotionConstraints): CameraFrame {
    this.desired = sanitizePose(pose, c);
    this.shown = clonePose(this.desired);
    this.safePosition = resolveObstructions(
      this.shown.target, positionFor(this.shown), c.obstacles,
    );
    this.safeRadius = this.safePosition.distanceTo(this.shown.target);
    return { pose: clonePose(this.shown), position: this.safePosition.clone() };
  }

  /**
   * Temporary cinematic focus overlays the base intent target as a subtle additive offset.
   * It never mutates the underlying desired pose or OrbitControls state.
   */
  advance(
    dt: number,
    constraints: CameraMotionConstraints,
    cinematicOffset: Vector3 | null = null,
    reducedMotion = false,
  ): CameraFrame {
    const c = constraints;
    const target = sanitizePose(this.desired, c);
    if (cinematicOffset && (cinematicOffset.x !== 0 || cinematicOffset.y !== 0 || cinematicOffset.z !== 0)) {
      target.target.add(cinematicOffset);
      clampFocus(target.target, c.bounds);
    }
    if (reducedMotion) return this.snapForFollow(target, c);
    const t = clamp(dt, 0, 0.25);
    const positionGain = dampFactor(t, 6.0);
    const angleGain = dampFactor(t, 7.0);
    const focalGain = dampFactor(t, cinematicOffset ? 4.5 : 5.8);
    this.shown.target.lerp(target.target, focalGain);
    clampFocus(this.shown.target, c.bounds);
    this.shown.azimuth = dampAngle(this.shown.azimuth, target.azimuth, t);
    this.shown.polar += (target.polar - this.shown.polar) * angleGain;
    this.shown.distance += (target.distance - this.shown.distance) * positionGain;
    this.shown.zoom += (target.zoom - this.shown.zoom) * positionGain;
    this.shown = sanitizePose(this.shown, c);

    const resolved = resolveObstructions(this.shown.target, positionFor(this.shown), c.obstacles);
    const safeRadius = resolved.distanceTo(this.shown.target);
    this.safeRadius += (safeRadius - this.safeRadius) * dampFactor(t, 12);
    const direction = resolved.clone().sub(this.shown.target).normalize();
    const candidate = this.shown.target.clone().addScaledVector(direction, this.safeRadius);
    this.safePosition = candidate;
    return { pose: clonePose(this.shown), position: this.safePosition.clone() };
  }

  private snapForFollow(pose: CameraPose, c: CameraMotionConstraints): CameraFrame {
    this.shown = clonePose(pose);
    this.safePosition = resolveObstructions(this.shown.target, positionFor(this.shown), c.obstacles);
    this.safeRadius = this.safePosition.distanceTo(this.shown.target);
    return { pose: clonePose(this.shown), position: this.safePosition.clone() };
  }
}
