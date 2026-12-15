import type {
  BuildingMaterial, BuildingPartSpec, EnvironmentLayout, EnvironmentProp,
  EnvironmentSurface, ScenePreset, ToolId, Vec3,
} from "@/lib/destruction";
import type { Weather } from "@/lib/contracts";

export type EnvironmentId = string;
export type EnvironmentStatus = "production" | "synthetic-test" | "draft";
export type ContentMode = "legacy-industrial" | "configured";

export interface EnvironmentPalette {
  sky: string;
  ground: string;
  accent: string;
  surface: Record<string, string>;
  materials: Partial<Record<BuildingMaterial, string>>;
}
export interface EnvironmentMaterialPreset {
  mode: "legacy" | "standard" | "toon";
  roughness?: number;
  metalness?: number;
  /** Indexed by BuildingMaterial. Texture IDs must exist in assets.textures. */
  textureByMaterial?: Partial<Record<BuildingMaterial, string>>;
}
export interface EnvironmentLightPreset {
  ambient: { color: string; intensity: number };
  hemisphere: { sky: string; ground: string; intensity: number };
  directional: { color: string; intensity: number; position: Vec3; shadows: boolean };
}
export interface EnvironmentAtmosphere {
  fog: { color: string; near: number; far: number } | null;
  background: string;
  haze: number;
}
export interface EnvironmentCameraPreset {
  overview: { position: Vec3; target: Vec3; zoom: number };
  focus: { position: Vec3; target: Vec3; zoom: number };
  near: number;
  far: number;
  /** Optional radius for camera orbit/pan framing. */
  radius: number;
}
export interface EnvironmentAsset {
  id: string;
  url: string;
  role: "environment" | "vehicle" | "pedestrian" | "machine" | "destruction" | "prop";
  /** GLB/GLTF models use the existing Three GLTFLoader. */
  type: "gltf";
  position?: Vec3;
  scale?: Vec3;
  rotation?: Vec3;
}
export interface EnvironmentTexture {
  id: string;
  url: string;
}
export interface EnvironmentAssetSet {
  models: readonly EnvironmentAsset[];
  textures: readonly EnvironmentTexture[];
  /** Identifiers of reusable models, not copies of the same GLTF. */
  shared: { vehicles: readonly string[]; pedestrians: readonly string[]; machines: readonly string[] };
}
export interface BuildingArchetype {
  id: string;
  label: string;
  source: "legacy-industrial" | "parts";
  /** World-space building parts in the same format as createBuilding. */
  parts?: readonly BuildingPartSpec[];
}
export interface EnvironmentContent {
  mode: ContentMode;
  terrain: { groundHeight: number; groundSize: Vec3; groundColor?: string };
  roads: readonly EnvironmentSurface[];
  surfaces: readonly EnvironmentSurface[];
  buildings: { active: string; archetypes: readonly BuildingArchetype[] };
  /** Environment-specific visual props, not destruction targets. */
  props: readonly EnvironmentProp[];
  agents: {
    traffic: readonly EnvironmentProp[];
    population: readonly EnvironmentProp[];
  };
}
export interface EnvironmentDestruction {
  defaultTool: ToolId;
  /** Multiplies the existing core material resistance; 1 preserves V4 behaviour. */
  strengthMultiplier: Partial<Record<BuildingMaterial, number>>;
  defaultTarget: Vec3;
}
export interface EnvironmentDefinition {
  id: EnvironmentId;
  label: string;
  description: string;
  status: EnvironmentStatus;
  /** Tags/filenames of user-provided visual references, if any. */
  references: readonly string[];
  seed: number;
  /** Maintains the existing SceneId union. New content is supplied through overrides. */
  compatibilitySceneId: "industrial";
  palette: EnvironmentPalette;
  materials: EnvironmentMaterialPreset;
  textures: readonly string[];
  lighting: EnvironmentLightPreset;
  atmosphere: EnvironmentAtmosphere;
  weather: { initial: Weather | null; available: readonly Weather[] };
  camera: EnvironmentCameraPreset;
  content: EnvironmentContent;
  destruction: EnvironmentDestruction;
  assets: EnvironmentAssetSet;
}
export interface ResolvedEnvironment {
  readonly definition: EnvironmentDefinition;
  readonly scene: ScenePreset;
  readonly layout: EnvironmentLayout;
  readonly buildingParts: readonly BuildingPartSpec[];
  readonly traffic: readonly EnvironmentProp[];
  readonly population: readonly EnvironmentProp[];
}
export interface EnvironmentReadyEvent {
  type: "environment:ready";
  id: string;
  revision: number;
}
export interface EnvironmentSwitchStartEvent {
  type: "environment:switch-start";
  from: string | null;
  to: string;
  revision: number;
}
export interface EnvironmentSwitchErrorEvent {
  type: "environment:switch-error";
  id: string;
  revision: number;
  error: string;
}
export interface EnvironmentUnloadEvent {
  type: "environment:unloaded";
  id: string;
  revision: number;
}
export type EnvironmentEvent =
  | EnvironmentReadyEvent
  | EnvironmentSwitchStartEvent
  | EnvironmentSwitchErrorEvent
  | EnvironmentUnloadEvent;
