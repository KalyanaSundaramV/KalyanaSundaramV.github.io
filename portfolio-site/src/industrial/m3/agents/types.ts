import type { ComponentType } from "react";

/** M3-E world coordinates: metres, Three.js X/Y/Z; Y is elevation. */
export type Point = readonly [number, number, number];
export type AgentKind = "pedestrian" | "vehicle";
export type PedestrianState =
  | "walking" | "waiting" | "crossing" | "avoiding"
  | "reacting" | "fleeing" | "returning";
export type VehicleState = "driving" | "queueing" | "stopped" | "rerouting";
export type AgentState = PedestrianState | VehicleState;
export type TrafficClass = "car" | "van" | "truck";

export interface GraphEdge {
  id: string;
  /** Ordered, WORLD-coordinate polyline with >=2 distinct points. */
  points: readonly Point[];
  /** Legal connections only; no implicit spatial snap between unrelated edges. */
  next: readonly string[];
}
export interface LanePath extends GraphEdge {
  kind: "lane";
  roadId: string;
  intersectionId?: string;
  speedLimit: number; // metres per second
  /** Optional clear lane width, metres, for class/route filtering. */
  widthM?: number;
}
export interface WalkPath extends GraphEdge {
  kind: "sidewalk" | "crossing";
  width: number;
  /** Crossing controls are derived by traffic occupancy or optional signal. */
  signalId?: string;
}
export type PathEdge = LanePath | WalkPath;
export interface Intersection {
  id: string;
  center: Point;
  /** Optional traffic-light phase; absent => pedestrian-priority unsignalized. */
  signalId?: string;
}
export interface Obstacle {
  id: string;
  kind: "building" | "wall" | "closure" | "debris";
  minX: number; maxX: number; minZ: number; maxZ: number;
}
export interface RoadGraph {
  /** Optional natural stops near benches, markets, trees and street furniture. */
  pointsOfInterest?: readonly { id:string; kind:string; position:Point }[];
  coordinateSystem: "three-world-xz";
  lanes: readonly LanePath[];
  sidewalks: readonly WalkPath[];
  crossings: readonly WalkPath[];
  intersections: readonly Intersection[];
  obstacles: readonly Obstacle[];
}
export interface AgentSpec {
  id: string;
  kind: AgentKind;
  /** An explicitly directed edge of the corresponding mode. */
  edgeId: string;
  /** Distance along edge. Defaults to 0; 0 <= progress < edge length. */
  progress?: number;
  speed?: number; // metres per second
  color?: string;
  vehicleClass?: TrafficClass;
}
export interface AgentSnapshot {
  readonly id: string;
  readonly kind: AgentKind;
  readonly state: AgentState;
  readonly edgeId: string;
  readonly position: Point;
  readonly heading: number; // radians; Three.js +Z forward
  readonly speed: number;
  readonly animationPhase: number;
  readonly reaction: number; // [0,1], for visible face/pose
  readonly vehicleClass?: TrafficClass;
  readonly color: string;
  readonly callout?: string;
  readonly wheelAngle?: number;
  readonly steeringAngle?: number;
  readonly braking?: boolean;
}
export type AgentEvent =
  | { type: "impact" | "dust" | "collapse"; position: Point; radius: number; severity?: number; id?: string }
  | { type: "road-blocked"; edgeIds: readonly string[]; reason?: string; id?: string }
  | { type: "road-cleared"; edgeIds: readonly string[]; id?: string };
export type GraphicsBudget = "low" | "medium" | "high" | "ultra";
export interface AgentBudget {
  maxPedestrians: number;
  maxVehicles: number;
  updateNearHz: number;
  updateFarHz: number;
  maxCallouts: number;
}
export const BUDGETS: Readonly<Record<GraphicsBudget, AgentBudget>> = {
  low: { maxPedestrians: 10, maxVehicles: 6, updateNearHz: 12, updateFarHz: 3, maxCallouts: 2 },
  medium: { maxPedestrians: 22, maxVehicles: 12, updateNearHz: 20, updateFarHz: 4, maxCallouts: 3 },
  high: { maxPedestrians: 36, maxVehicles: 18, updateNearHz: 25, updateFarHz: 5, maxCallouts: 4 },
  ultra: { maxPedestrians: 55, maxVehicles: 26, updateNearHz: 30, updateFarHz: 6, maxCallouts: 5 },
};
export interface VehicleAssetProps {
  vehicleClass: TrafficClass;
  color: string;
  lod: "near" | "far";
  /** Optional per-frame telemetry for compatible procedural/GLB shells. */
  telemetry?: {current:VehicleVisualTelemetry};
}
export interface VehicleVisualTelemetry {
  wheelAngle: number;
  steeringAngle: number;
  speed: number;
  braking: boolean;
}
export type VehicleAssetRenderer = ComponentType<VehicleAssetProps>;
