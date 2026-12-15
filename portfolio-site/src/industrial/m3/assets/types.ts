/** Visual-only contract for V4_M2_10. No damage/route authority lives here. */
export type M3Vec3 = readonly [number, number, number];
export type VehicleKind = "car" | "van" | "truck" | "utility";
export type M3ToolId =
  | "wrecking-ball"
  | "crusher"
  | "hammer"
  | "plasma"
  | "dynamite";

export type ModelLOD = 0 | 1 | 2;

export interface VehicleVisualProps {
  id: string;
  kind?: VehicleKind;
  /** Existing EnvironmentProp.scale = [length X, roof height Y, width Z] */
  dimensions: M3Vec3;
  color?: string;
  headlights?: boolean;
  /** Optional traffic-state hint. Parent position remains authoritative. */
  braking?: boolean;
  lodBias?: number;
}

export interface MachineVisualProps {
  tool: M3ToolId;
  /** Existing monotonically increasing trigger pulse, 0 = idle. */
  pulse: number;
  /** Existing impact target; world-coordinate meters. */
  target: M3Vec3;
  /** Same simulation time multiplier as the baseline actor. */
  playbackRate: number;
  /** Required for identical clearance/yaw logic, pass current ScenePreset. */
  scene: import("../../../lib/destruction").ScenePreset;
}

export type M3VisualEvent =
  | { type: "m3:tool-activated"; tool: M3ToolId; pulse: number; target: M3Vec3; playbackRate: number }
  | { type: "m3:traffic-state"; id: string; braking: boolean; headlights: boolean }
  | { type: "m3:machine-reset"; pulse: 0 };

/** Existing tool events are adapted via props; no dispatcher is required. */
