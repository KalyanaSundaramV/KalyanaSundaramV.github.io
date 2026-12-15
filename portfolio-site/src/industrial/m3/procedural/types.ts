export type ProceduralEnvironmentId = "industrial" | "homestead" | "village" | "civic" | "metro";

export type ProceduralRoadNode = {
  id: string;
  position: readonly [number, number, number];
  junctionRadius: number;
};

export type ProceduralRoadEdge = {
  id: string;
  from: string;
  to: string;
  roadClass: "arterial" | "collector" | "local" | "service" | "alley";
  widthM: number;
  centerline: readonly (readonly [number, number, number])[];
  speedMps: number;
};

export type ProceduralParcel = {
  id: string;
  kind: string;
  center: readonly [number, number, number];
  widthM: number;
  depthM: number;
  heightM: number;
  yaw: number;
  plot: readonly (readonly [number, number])[];
  buildingType: string;
  hasCourtyard?: boolean;
  hasLightwell?: boolean;
};

export type ProceduralBlock = {
  id: string;
  polygon: readonly (readonly [number, number])[];
  parcels: readonly ProceduralParcel[];
};

export type ValidationReport = {
  isValid: boolean;
  connectedComponents: number;
  orphanedSegments: number;
  deadEndLoops: number;
  minTurningRadius: number;
  selfIntersectingParcels: number;
  heroClearanceViolations: number;
  estimatedDrawCalls: number;
  issues: readonly string[];
};

export type ProceduralSettlementCandidate = {
  environmentId: ProceduralEnvironmentId;
  seed: number;
  timestamp: number;
  nodes: readonly ProceduralRoadNode[];
  edges: readonly ProceduralRoadEdge[];
  blocks: readonly ProceduralBlock[];
  parcels: readonly ProceduralParcel[];
  validation: ValidationReport;
  status: "pending" | "approved" | "rejected";
};
