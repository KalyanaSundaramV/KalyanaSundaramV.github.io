export type StructuralState =
  | 'intact' | 'damaged' | 'overloaded' | 'unstable'
  | 'releasing' | 'falling' | 'settled' | 'destroyed';
export type ElementKind = 'foundation' | 'column' | 'wall' | 'beam' | 'girder' | 'floor' |
  'joist' | 'roof' | 'partition' | 'stair' | 'shaft' | 'pipe' | 'machine' |
  'trim' | 'window' | 'ceiling' | 'rebar';
export type Vec3 = [number,number,number];
export interface StructuralElement {
  id: string; kind: ElementKind; bay: number; level: number;
  mass: number; capacity: number; integrity: number;
  /** Original, physically contacting bearing members; NEVER synthesize foundation fallbacks. */
  supports: string[]; state: StructuralState; load: number;
  structural: boolean; position: Vec3; size: Vec3;
  /** True when resting directly on soil/bedrock; distinct from indestructible foundation kind. */
  grounded?: boolean;
  /** Optional authored material name for physics calibration. */
  material?: string;
  /** Optional direct attachment: decor has no ability to carry load. */
  anchor?: boolean;
}
export type FractureEvent =
  | {type:'integrity';elementId:string;remaining:number;source:'fracture'}
  | {type:'fracture';elementId:string;lostFraction:number;source:'fracture'}
  | {type:'impact';elementId:string;impulse:number;source:'physics'}
  | {type:'settled';elementId:string;source:'physics'};
export interface ClusterReleasePlan {
  readonly id: string;
  readonly memberIds: readonly string[];
  readonly reason: 'unsupported' | 'overload' | 'overturning';
  readonly toppleDirection: readonly [number, number] | null;
  readonly pivot: readonly [number, number] | null;
  readonly centerOfMass: Vec3;
  readonly totalMass: number;
}
export interface StructuralSnapshot {
  remainingLoadBearingElements:number; remainingUpperFloorSections:number;
  unsupportedClusters:string[][]; activeFallingBodies:number;
  settledStructuralBodies:number; structuralShellCompletion:boolean;
  states:Record<string,StructuralState>;
  stabilityStatus?:string|null;
  overturningDirection?:readonly [number,number]|null;
  activeCompoundClusters?:number;
  pendingReleases?:number;
}
export interface ReleaseRequest {
  ids:string[];origin:Vec3;mass:number;delaySteps:number;
  reason:'unsupported'|'overload'|'overturning';
  toppleDirection?:readonly [number,number]|null;
  pivot?:readonly [number,number]|null;
}

/** W01/W02 contract V1. These declarations do not activate a live fracture
 * producer; W02-P1 consumes mock deltas through StructuralEngine only.
 */
export type FractureStructureMaterialV1 =
  | 'brick' | 'concrete' | 'reinforced-concrete' | 'steel'
  | 'glass' | 'plaster' | 'wood' | 'stone' | 'tile';
export type StructuralConnectionRoleV1 = 'bearing' | 'attachment';
export interface StructuralConnectionV1 {
  /** Derived from the original directed supporter -> dependent pair. */
  readonly id:string;
  readonly supporterId:string;
  readonly dependentId:string;
  readonly role:StructuralConnectionRoleV1;
  /** Candidate authored contact region, optional until W01 geometry coordination. */
  readonly contactRegionWorld?: {
    readonly center:Vec3;
    readonly normal:Vec3;
    readonly axisU:Vec3;
    readonly axisV:Vec3;
    readonly halfSize:readonly [number,number];
  };
}
export interface FractureStructureDeltaV1 {
  readonly schemaVersion:1;
  readonly assemblyId:string;
  readonly graphId:string;
  readonly sessionEpoch:number;
  readonly simTick:number;
  readonly sequence:number;
  readonly eventId:string;
  readonly partId:string;
  readonly source:'impact'|'stress'|'detach';
  readonly contactPoint:Vec3;
  readonly contactNormal:Vec3;
  readonly material:FractureStructureMaterialV1;
  readonly removedVolumeDelta:number;
  readonly residualIntegrity:number;
  /** Positive, session-local, contiguous W01 event revision per original part. */
  readonly revision:number;
  /** Sorted, unique, newly severed ORIGINAL connection IDs. */
  readonly severedConnectionIds:readonly string[];
}
export type StructuralDeltaQueueResult =
  | {status:'queued'|'duplicate'}
  | {status:'rejected'|'stale';reason:string};
export interface StructuralDeltaFlushResult {
  /** Applied in deterministic (simTick, sequence) order. */
  appliedEventIds:string[];
  /** Rejected at commit due to semantically invalid integrity changes. */
  rejectedEventIds:string[];
  /** A revision gap blocks this event and all later events. */
  blockedBy?:{partId:string;expectedRevision:number;receivedRevision:number};
  /** Invalid integrity value rejected at commit; corrected revision may be resent. */
  blockedOnInvalidEventId?:string;
  remainingQueued:number;
}
