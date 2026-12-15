import type { Object3D } from "three";

/** World-space meters, matching the demolition scene coordinate system. */
export type CameraPoint = readonly [number, number, number];
export type CameraBounds = {
  min: CameraPoint;
  max: CameraPoint;
};
export type CameraObstacle = {
  bounds: CameraBounds;
  /** False for the main hero: collide with it, but do not ray-occlude its own target. */
  blocksView?: boolean;
};
export type CameraPresetId =
  | "hero"
  | "perspective-orbit"
  | "street-level"
  | "isometric"
  | "tactical-overhead"
  | "destruction-follow";
export type CameraProjection = "perspective" | "orthographic";
export type CameraZoomLimits = {
  /** Radial distance in meters in perspective projection. */
  minDistance: number;
  maxDistance: number;
  /** Multipliers of the 24m orthographic vertical world span. */
  minOrthoZoom: number;
  maxOrthoZoom: number;
};
export type CameraFocusRequest = {
  point: CameraPoint;
  bounds?: CameraBounds;
  /** Keep the player's orbit bearing by default. */
  preserveAngle?: boolean;
};
export type CameraEffectEvent =
  | { type: "impact"; point: CameraPoint; magnitude?: number }
  | { type: "collapse-start"; point: CameraPoint; magnitude?: number }
  | {
      type: "major-fragment-fall";
      point: CameraPoint;
      magnitude?: number;
      /** Optional live physics/visual object, supplied by the effects integrator. */
      object?: Object3D;
      /** An alternative to object, sampled synchronously on every render frame. */
      samplePosition?: () => CameraPoint | null;
      durationMs?: number;
    }
  | { type: "collapse-complete"; point: CameraPoint; magnitude?: number };
export type CameraCommand =
  | "zoom-in"
  | "zoom-out"
  | "focus"
  | "reset"
  | "focus-target"
  | { type: "preset"; preset: CameraPresetId }
  | { type: "focus"; request: CameraFocusRequest }
  | { type: "inspection"; enabled: boolean }
  | { type: "auto-orbit"; enabled: boolean }
  | { type: "shake-intensity"; intensity: number };
