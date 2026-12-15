export { AgentsController, createAgentsController, validateRoadGraph } from "./controller";
export { adaptLegacyIndustrialWorld } from "./legacyAdapter";
export { AgentsLayer } from "./AgentsLayer";
export { PedestrianAvatar, VehicleAvatar, DefaultVehicleAsset, DEFAULT_VEHICLE_ASSETS } from "./avatars";
export { CalloutOverlay } from "./CalloutOverlay";
export { atDistance, edgeLength, edgeHitsObstacle, segmentHitsObstacle } from "./geometry";
export { layoutCallouts } from "./calloutLayout";
export { BUDGETS } from "./types";
export type {
  AgentKind, AgentBudget, AgentEvent, AgentSnapshot, AgentSpec, AgentState,
  GraphicsBudget, GraphEdge, Intersection, LanePath, WalkPath, RoadGraph,
  Obstacle, Point, TrafficClass, VehicleAssetProps, VehicleAssetRenderer,
  PedestrianState, VehicleState
} from "./types";
export type { LegacyProp, LegacySurface, LegacyWorldInput, AdaptedAgents } from "./legacyAdapter";
export type { AgentsLayerProps, DebrisCircle } from "./AgentsLayer";
export type { ScreenBubble, ScreenBounds, PlacedBubble } from "./calloutLayout";

export { VEHICLE_DIMENSIONS, dimensionsFor, followingGap, brakingSpeed,
  wheelAngularSpeed, steeringForCurvature } from "./vehicleDynamics";
export { curvedConnector } from "./geometry";
export type {VehicleDimensions} from "./vehicleDynamics";
export type {VehicleVisualTelemetry} from "./types";
