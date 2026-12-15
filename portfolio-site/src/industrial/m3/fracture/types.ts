import type { BuildingPartSpec, ToolId, Vec3 } from "@/lib/destruction";

/** Compatible with V4_M2_10 tool IDs and world-space metre coordinates. */
export type { Vec3, ToolId };
export type FractureMaterial =
  | "brick" | "concrete" | "reinforced-concrete" | "steel"
  | "glass" | "plaster" | "wood" | "stone" | "tile";
export type FracturePart = Pick<BuildingPartSpec,
  "id" | "kind" | "shape" | "position" | "rotation" | "scale" | "color"> & {
  material: FractureMaterial;
  /** Only box/glass proxy geometry is supported by the current extrusion builder. */
  shape: "box" | "glass";
};
export type DamageStage = "intact" | "cracked" | "cratered" | "removed";
export type DebrisShape = "wedge" | "splinter" | "shard" | "chunk" | "slab";
export type DetailBudget = "low" | "medium" | "high";
export type LocalPoint = [number, number];

export interface FractureConfig {
  cellSize: number;
  maxCellsPerPart: number;
  /** Maximum chips emitted by one impact, NOT rigid bodies. */
  maxDebrisPerImpact: number;
  /** Each budget is a global limit across all registered parts. */
  budget: DetailBudget;
  seed: number;
  /** Opt-in Industrial gravity-first fragment motion. */
  gravityFirst?: boolean;
}
export interface ImpactRequest {
  partId: string;
  position: Vec3;
  /** Propagation/penetration vector, NOT a surface normal. */
  direction: Vec3;
  radius: number;
  /** Baseline V4_M2_10 toolEnergy values (12.6..204.8). */
  energy: number;
  toolId: ToolId;
}
export interface StressRequest {
  partId: string;
  position: Vec3;
  radius: number;
  /** Stress contribution 0..1 or higher; 1 ≈ fracture threshold. */
  intensity: number;
  direction?: Vec3;
}
export interface FractureCell {
  id: string;
  row: number;
  column: number;
  /** Polygon in the two dominant local axes; deliberately jagged. */
  polygon: LocalPoint[];
  center: LocalPoint;
  area: number;
  fullVolume: number;
  damage: number;
  stage: DamageStage;
  /** +1 means the positive thickness face was struck. */
  dentSide: 1 | -1;
  /** Stable first-hit cut; never re-centered during repeated damage. */
  scar?: {
    center: LocalPoint;
    heading: number;
    material: FractureMaterial;
    seed: number;
  };
}
export interface PartFractureState {
  part: FracturePart;
  /** u,v local axes; thicknessAxis is normal to the fracture plane. */
  axes: { u: 0 | 1 | 2; v: 0 | 1 | 2; thickness: 0 | 1 | 2 };
  rows: number;
  columns: number;
  cells: FractureCell[];
  revision: number;
  originalVolume: number;
  removedVolume: number;
  survivingVolume: number;
  /** Connectivity alone does not imply structural support/failure. */
  clusters: SurvivingCluster[];
}
export interface SurvivingCluster {
  id: string;
  partId: string;
  cellIds: string[];
  volume: number;
  centroidWorld: Vec3;
}
export interface CellDelta {
  id: string;
  before: DamageStage;
  after: DamageStage;
  damage: number;
  newlyRemovedVolume: number;
}
export interface GeometryUpdate {
  partId: string;
  revision: number;
  /** New renderer geometry must be built from the updated state. */
  dirtyCellIds: string[];
  survivingCellIds: string[];
  remainingVolume: number;
}
export interface DebrisDescriptor {
  id: string;
  partId: string;
  material: FractureMaterial;
  shape: DebrisShape;
  position: Vec3;
  rotation: Vec3;
  size: Vec3;
  impulse: Vec3;
  /** Optional bounded initial velocity; absent retains the legacy impulse path. */
  launchVelocity?: Vec3;
  /** Conservative hull radius for staged Industrial admission. */
  spawnRadius?: number;
  /** Original release elevation, retained through staged physical admission. */
  releaseOriginY?: number;
  /** Internal snapshot flag: pending chips retain active-fragment shadows. */
  pendingPhysical?: boolean;
  /** Render-only flight for overflow chips (no structural/collision authority). */
  visualFlight?: { startTime: number; velocity: Vec3 };
  /** Actual modeled solid material; never include dust. */
  volume: number;
}
export interface VolumeLedger {
  originalVolume: number;
  removedVolume: number;
  survivingVolume: number;
  generatedDebrisVolume: number;
  /** Volume represented by currently retained visual descriptors. */
  visibleDebrisVolume: number;
  dustVolume: number;
}
export interface FractureResult {
  partId: string;
  damagedCells: CellDelta[];
  survivingGeometryUpdates: GeometryUpdate[];
  /** New connected regions of survived material (support TBD externally). */
  survivingClusters: SurvivingCluster[];
  /** Clusters of removed material converted into debris this event. */
  detachedClusters: { cellIds: string[]; volume: number; centroidWorld: Vec3 }[];
  removedVolume: number;
  debris: DebrisDescriptor[];
  ledger: VolumeLedger;
  structuralIntegrityChanges: {
    before: number;
    after: number;
    delta: number;
    /** Optional, not a building-wide stability decision. */
    disconnectedCellIds: string[];
  };
}
/** Synchronous, per-instance notifications. No global DOM events are created. */
export type FractureEvent =
  | { type: "fracture:change"; source: "impact" | "stress" | "detach"; result: FractureResult }
  | { type: "fracture:reset"; partId?: string };
export type FractureListener = (event: FractureEvent) => void;

export interface FractureStructuralPort {
  requestFracture(impact: ImpactRequest): FractureResult;
  applyStressDamage(stress: StressRequest): FractureResult;
  getSurvivingClusters(partId: string): SurvivingCluster[];
  detachCluster(partId: string, clusterId: string): FractureResult;
  getState(partId: string): PartFractureState;
  reset(partId?: string): void;
  subscribe(listener: FractureListener): () => void;
}
