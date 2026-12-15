/** Read-only bridge: the structural/fracture worker owns these measurements. */
export type DemolitionPhase =
  | 'Awaiting Simulation' | 'Structure Intact' | 'Partial Damage'
  | 'Structural Instability' | 'Partial Collapse'
  | 'Upper Floors Cleared' | 'Shell Cleared' | 'Debris Settling';

export interface ElementReading {
  readonly id:string;
  readonly kind:string;
  readonly level:number;
  readonly structural:boolean;
  readonly integrity:number;
  readonly state:string;
}
export interface StructuralTelemetryInput {
  readonly simulationReady:boolean;
  readonly elements: readonly ElementReading[];
  readonly unsupportedClusters:number;
  readonly activeFallingStructuralBodies:number;
  readonly activeDebris:number;
  readonly settledDebris:number;
  readonly collapseOccurred:boolean;
  readonly materialOriginalVolume:number|null;
  readonly materialRemovedVolume:number|null;
  readonly stabilityStatus?:string|null;
  readonly overturningDirection?:readonly [number,number]|null;
  readonly activeCompoundClusters?:number;
  readonly pendingReleases?:number;
}
export interface StructuralReport {
  readonly ready:boolean;
  readonly phase:DemolitionPhase;
  readonly shellIntegrityPct:number|null;
  readonly shellRemaining:number;
  readonly shellTotal:number;
  readonly upperRemaining:number;
  readonly upperTotal:number;
  readonly criticalSupportsRemaining:number;
  readonly criticalSupportsTotal:number;
  readonly unstableSections:number;
  readonly unsupportedClusters:number;
  readonly activeFallingStructuralBodies:number;
  readonly activeDebris:number;
  readonly settledDebris:number;
  readonly damagedMaterialPct:number|null;
  readonly collapseOccurred:boolean;
  readonly stabilityStatus:string|null;
  readonly overturningDirection:readonly [number,number]|null;
  readonly activeCompoundClusters:number;
  readonly pendingReleases:number;
  readonly nextStep:string;
}
export interface FrameMetrics {
  readonly fps:number|null;
  readonly frameTimeMs:number|null;
  readonly frame1PctLowFps:number|null;
  readonly frameP50Ms:number|null;
  readonly frameP95Ms:number|null;
  readonly frameP99Ms:number|null;
  readonly frameMaxMs:number|null;
  readonly frameSpikes:number;
  readonly samples:number;
  readonly activeRigidbodies:number|null;
  readonly sleepingRigidbodies:number|null;
  readonly totalDynamicRigidbodies:number|null;
  readonly physicsStepsPerSec:number|null;
  readonly debrisCount:number|null;
  readonly drawCalls:number|null;
  readonly triangleEstimate:number|null;
  readonly gpuTimeMs:number|null;
  readonly gpuBound:boolean|null;
  readonly efficiencyTier:0|1|2|3;
  readonly governorReason:string;
  readonly observedAtMs:number;
}
export interface ActionConfirmation {
  readonly title:string;
  readonly detail:string;
  readonly severity:'info'|'warning'|'critical';
}
export type BenchmarkPhase = 'intact'|'active-destruction'|'full-collapse';
export interface BenchmarkResult {
  phase:BenchmarkPhase;
  durationMs:number;
  valid:boolean;
  invalidReason:string|null;
  samples:number;
  medianFps:number|null;
  worstFrameP95Ms:number|null;
  peakDrawCalls:number|null;
  peakTriangles:number|null;
  peakActiveRigidbodies:number|null;
  peakDebris:number|null;
  collectedAt:string;
}
