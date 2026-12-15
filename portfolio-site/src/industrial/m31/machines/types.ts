import type { ScenePreset, Vec3 } from "../../../lib/destruction";
import type { M3ToolId } from "../../m3/assets/types";

/** All coordinates are world meters; Y is up. Ground returns the terrain top at x,z. */
export type GroundQuery = (x: number, z: number) => number;
export type BoundsXZ = Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number; source?: "target" | "world" }>;
export type MachinePoint = readonly [number, number, number];

export interface MachineryProps {
  tool: M3ToolId;
  pulse: number;
  target: Vec3;
  playbackRate: number;
  scene: ScenePreset;
  /** A reset or world change should change the React key; resetToken additionally resets the animation. */
  resetToken?: number;
  /** Top of the configured terrain collider. Zero in the legacy V4 scene. */
  groundHeight?: number;
  /** Optional heightfield/raycast adapter for non-planar terrain (must be synchronous). */
  sampleGround?: GroundQuery;
  /** World AABBs of buildings/obstacles, supplied by the scene adapter. */
  obstacles?: readonly BoundsXZ[];
  /** Bounding-box height of the target structure; limits rig scale for small scenes. */
  buildingHeight?: number;
}

export interface MachineImpactDetail {
  type: "m31:tool-impact";
  tool: M3ToolId;
  pulse: number;
  /** Gameplay fracture point, NOT an independently computed collision result. */
  point: Vec3;
}
/** Dispatch on the R3F canvas from the existing BuildingAssembly strike callback, exactly once. */
export const M31_IMPACT_EVENT = "m31:tool-impact" as const;
