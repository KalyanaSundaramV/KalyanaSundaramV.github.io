import type { CameraPresetId, CameraProjection, CameraZoomLimits } from "./types";

export type CameraPresetDefinition = {
  id: CameraPresetId;
  label: string;
  projection: CameraProjection;
  /** Spherical azimuth in radians from +Z, polar from world +Y. */
  azimuth: number;
  polar: number;
  /** Perspective camera radius in meters. */
  distance: number;
  /** Orthographic zoom factor: 24m / visible vertical world span. */
  orthoZoom: number;
  autoFollow: boolean;
};
export const CAMERA_PRESETS: Readonly<Record<CameraPresetId, CameraPresetDefinition>> = {
  hero: {
    id: "hero", label: "Hero", projection: "perspective",
    azimuth: 0.34, polar: 1.22, distance: 39, orthoZoom: 1.12, autoFollow: true,
  },
  "perspective-orbit": {
    id: "perspective-orbit", label: "Perspective Orbit", projection: "perspective",
    azimuth: 0.58, polar: 1.06, distance: 38, orthoZoom: 1.08, autoFollow: false,
  },
  "street-level": {
    id: "street-level", label: "Street-Level", projection: "perspective",
    azimuth: 0.48, polar: 1.60, distance: 29, orthoZoom: 1.15, autoFollow: false,
  },
  isometric: {
    id: "isometric", label: "Isometric", projection: "orthographic",
    azimuth: 0.70, polar: 0.95, distance: 37, orthoZoom: 0.93, autoFollow: false,
  },
  "tactical-overhead": {
    id: "tactical-overhead", label: "Tactical Overhead", projection: "orthographic",
    azimuth: 0.01, polar: 0.20, distance: 45, orthoZoom: 0.80, autoFollow: false,
  },
  "destruction-follow": {
    id: "destruction-follow", label: "Destruction Follow", projection: "perspective",
    azimuth: 0.30, polar: 1.19, distance: 35, orthoZoom: 1.10, autoFollow: true,
  },
};

/** A smaller ceiling than the original zoom=5.5 overview prevents giant sky/ground views. */
export const DEFAULT_CAMERA_ZOOM_LIMITS: CameraZoomLimits = {
  minDistance: 17,
  maxDistance: 55,
  minOrthoZoom: 0.76,
  maxOrthoZoom: 2.4,
};
export const CAMERA_FOV_DEGREES = 42;
export const ORTHOGRAPHIC_VERTICAL_SPAN = 24;
