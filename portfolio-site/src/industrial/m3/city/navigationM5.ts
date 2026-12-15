/**
 * W05 M5.1 additive navigation DATA snapshot. The M3 road graph remains the
 * authority; W06 owns curved connector geometry, yield logic, runtime graph
 * replacement and any future connector-generator / policy revision tokens.
 *
 * This module is pure and is NOT wired into the active W06 adapter.
 */
import {
  M3_ROAD_GRAPH, type DistrictRoadGraph, type XYZ, type RoadClass,
} from "./roadGraph";
import { createPedestrianNavigation } from "./navigation";
import { createNavigationDataRevision, type NavigationRevisionField } from "./navigationRevision";

export type M5WalkKind = "sidewalk" | "corner" | "crosswalk";
export type M5Polyline = readonly XYZ[];

export interface M5Junction {
  readonly id: string;
  readonly position: XYZ;
  readonly junctionRadiusM: number;
  readonly control: "unspecified";
}
export interface M5Road {
  readonly id: string;
  readonly fromJunctionId: string;
  readonly toJunctionId: string;
  readonly roadClass: RoadClass;
  readonly widthM: number;
  readonly shoulderM: number;
  readonly speedMps: number;
  readonly centerline: M5Polyline;
}
export interface M5Lane {
  readonly id: string;
  readonly roadId: string;
  readonly fromJunctionId: string;
  readonly toJunctionId: string;
  readonly direction: "forward" | "reverse";
  readonly widthM: number;
  readonly maxSpeedMps: number;
  readonly centerline: M5Polyline;
}
export interface M5PermittedTurn {
  readonly id: string; // W06's existing turn:${incomingLaneId}:${outgoingLaneId}
  readonly junctionId: string;
  readonly incomingLaneId: string;
  readonly outgoingLaneId: string;
  readonly connector: "w06-curved";
  /** Ownership marker, NOT a claim about historical traffic priority. */
  readonly yieldPolicy: "w06-agent-owned";
}
export interface M5WalkArc {
  readonly id: string;
  readonly sourceWalkLinkId: string;
  readonly from: string;
  readonly to: string;
  readonly kind: M5WalkKind;
  readonly centerline: M5Polyline;
  readonly widthM: number;
  readonly accessible: boolean;
  readonly maxSpeedMps: number;
}
export interface M5Crossing {
  readonly id: string;
  readonly junctionId: string;
  readonly walkLinkId: string;
  readonly position: XYZ;
}
export interface M5SafeZone {
  readonly id: string;
  readonly kind: "corner" | "sidewalk";
  readonly center: XYZ;
  readonly radiusM: number;
}
export interface M5NavigationContract {
  readonly schemaVersion: "m5-navigation/1.0";
  readonly sourceRoadGraphSchema: "m3d-roadgraph/1.0";
  readonly legacyNavigationSchema: "m31c-navigation/1.0";
  readonly units: "metres";
  readonly coordinateSystem: "right-handed-X-east-Y-up-Z-south";
  readonly trafficHand: "right";
  /** Navigation data only; W06 connector and policy revisions are independent. */
  readonly revisionScope: "w05-navigation-data";
  readonly revision: string;
  readonly junctions: readonly M5Junction[];
  readonly roads: readonly M5Road[];
  readonly lanes: readonly M5Lane[];
  readonly permittedTurns: readonly M5PermittedTurn[];
  readonly walkingArcs: readonly M5WalkArc[];
  readonly crossings: readonly M5Crossing[];
  readonly pedestrianSafeZones: readonly M5SafeZone[];
  /**
   * None is operational in P0. A later authorized source + W06 route migration
   * must pass oriented swept-vehicle body AND junction/connector/crossing tests
   * before a yard can become an operational truck destination.
   */
  readonly yardAccess: {
    readonly operationalYardIds: readonly string[];
    readonly requiredTruckActivationGate: "oriented-swept-vehicle-and-junction-validation";
  };
  readonly migration: {
    readonly preserveExistingIds: true;
    readonly resetAgentProgressOnRevisionChange: true;
    readonly reinitializeAgentPathLength: true;
    readonly requireSafeSceneBoundary: true;
    readonly legacyStraightEdgeId: string;
  };
}

const copyPoint = (p: XYZ): XYZ => [p[0], p[1], p[2]];
const copyLine = (points: readonly XYZ[]): XYZ[] => points.map(copyPoint);
const sorted = <T extends { readonly id: string }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function idsUnique(items: readonly { id: string }[], label: string): void {
  const ids = new Set<string>();
  for (const item of items) {
    if (typeof item.id !== "string" || item.id.length === 0 || ids.has(item.id)) {
      throw new Error(`Invalid or duplicated ${label} ID: ${String(item.id)}`);
    }
    ids.add(item.id);
  }
}
function positive(value: number, description: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${description}`);
  }
}
function point(p: XYZ, description: string): void {
  if (!Array.isArray(p) || p.length !== 3 || p.some(n => !Number.isFinite(n))) {
    throw new Error(`Invalid ${description}`);
  }
}
function line(points: readonly XYZ[], description: string): void {
  if (!Array.isArray(points) || points.length < 2) throw new Error(`Invalid ${description}`);
  for (const p of points) point(p, description);
  if (!points.slice(1).some((p, i) =>
    Math.hypot(p[0] - points[i][0], p[2] - points[i][2]) > 1e-8)) {
    throw new Error(`Degenerate ${description}`);
  }
}

function validateSource(graph: DistrictRoadGraph): void {
  if (graph.schemaVersion !== "m3d-roadgraph/1.0" ||
      graph.units !== "metres" ||
      graph.coordinateSystem !== "right-handed-X-east-Y-up-Z-south" ||
      graph.trafficHand !== "right") {
    throw new Error("Unsupported M3 road graph contract");
  }
  for (const [items, name] of [
    [graph.nodes, "junction"], [graph.edges, "road"], [graph.lanes, "lane"],
    [graph.pedestrianNodes, "walk node"], [graph.sidewalkPaths, "walk link"],
    [graph.crossingNodes, "crossing"], [graph.pedestrianSafeZones, "safe zone"],
  ] as const) idsUnique(items, name);
  const junctionIds = new Set(graph.nodes.map(n => n.id));
  const edgeById = new Map(graph.edges.map(e => [e.id, e]));
  const laneById = new Map(graph.lanes.map(l => [l.id, l]));
  const walkNodeIds = new Set(graph.pedestrianNodes.map(n => n.id));
  const walkLinkById = new Map(graph.sidewalkPaths.map(w => [w.id, w]));
  for (const n of graph.nodes) {
    point(n.position, `junction ${n.id}`);
    positive(n.junctionRadius, `junction radius ${n.id}`);
  }
  for (const e of graph.edges) {
    if (!junctionIds.has(e.from) || !junctionIds.has(e.to) ||
        e.from === e.to || !["collector", "local", "service", "alley"].includes(e.roadClass)) {
      throw new Error(`Invalid road endpoint or class: ${e.id}`);
    }
    positive(e.widthM, `road width ${e.id}`);
    positive(e.speedMps, `road speed ${e.id}`);
    if (!Number.isFinite(e.shoulderM) || e.shoulderM < 0) {
      throw new Error(`Invalid shoulder ${e.id}`);
    }
    line(e.centerline, `road line ${e.id}`);
    for (const lane of e.lanes) {
      const source = laneById.get(lane.id);
      if (!source || lane.edgeId !== e.id ||
          source.edgeId !== lane.edgeId || source.from !== lane.from ||
          source.to !== lane.to || source.travelDirection !== lane.travelDirection ||
          source.widthM !== lane.widthM || source.maxSpeedMps !== lane.maxSpeedMps ||
          source.centerline.length !== lane.centerline.length ||
          !source.centerline.every((p, i) =>
            p.every((coordinate, axis) => coordinate === lane.centerline[i][axis]))) {
        throw new Error(`Road lane mismatch: ${e.id}/${lane.id}`);
      }
    }
  }
  for (const l of graph.lanes) {
    const e = edgeById.get(l.edgeId);
    if (!e || !e.lanes.some(x => x.id === l.id)) throw new Error(`Orphan lane ${l.id}`);
    if (!(l.travelDirection === "forward" && l.from === e.from && l.to === e.to) &&
        !(l.travelDirection === "reverse" && l.from === e.to && l.to === e.from)) {
      throw new Error(`Invalid lane orientation ${l.id}`);
    }
    positive(l.widthM, `lane width ${l.id}`);
    positive(l.maxSpeedMps, `lane speed ${l.id}`);
    line(l.centerline, `lane line ${l.id}`);
  }
  for (const n of graph.pedestrianNodes) point(n.position, `walk node ${n.id}`);
  for (const w of graph.sidewalkPaths) {
    if (!walkNodeIds.has(w.from) || !walkNodeIds.has(w.to) ||
        !["sidewalk", "corner", "crosswalk"].includes(w.kind) ||
        typeof w.accessible !== "boolean") {
      throw new Error(`Invalid walk link ${w.id}`);
    }
    positive(w.widthM, `walk width ${w.id}`);
    line(w.centerline, `walk line ${w.id}`);
  }
  for (const c of graph.crossingNodes) {
    if (!junctionIds.has(c.nodeId) || walkLinkById.get(c.walkLinkId)?.kind !== "crosswalk") {
      throw new Error(`Invalid crossing ${c.id}`);
    }
    point(c.position, `crossing ${c.id}`);
  }
  for (const zone of graph.pedestrianSafeZones) {
    if (zone.kind !== "corner" && zone.kind !== "sidewalk") throw new Error(`Invalid zone ${zone.id}`);
    point(zone.center, `zone ${zone.id}`);
    positive(zone.radiusM, `zone radius ${zone.id}`);
  }
  if (!graph.compatibility || typeof graph.compatibility.legacyStraightEdgeId !== "string") {
    throw new Error("Missing legacy traffic compatibility ID");
  }
}

/** Navigation-significant fields only. Individual collections are sorted by ID;
 * each coordinate polyline retains its original directed point order. */
function revisionProjection(data: M5NavigationContract): NavigationRevisionField[] {
  return [
    data.schemaVersion, data.sourceRoadGraphSchema, data.legacyNavigationSchema,
    data.units, data.coordinateSystem, data.trafficHand,
    sorted(data.junctions).map(x => [x.id, x.position, x.junctionRadiusM, x.control]),
    sorted(data.roads).map(x => [x.id, x.fromJunctionId, x.toJunctionId, x.roadClass,
      x.widthM, x.shoulderM, x.speedMps, x.centerline]),
    sorted(data.lanes).map(x => [x.id, x.roadId, x.fromJunctionId, x.toJunctionId,
      x.direction, x.widthM, x.maxSpeedMps, x.centerline]),
    sorted(data.permittedTurns).map(x => [x.id, x.junctionId, x.incomingLaneId,
      x.outgoingLaneId, x.connector, x.yieldPolicy]),
    sorted(data.walkingArcs).map(x => [x.id, x.sourceWalkLinkId, x.from, x.to,
      x.kind, x.centerline, x.widthM, x.accessible, x.maxSpeedMps]),
    sorted(data.crossings).map(x => [x.id, x.junctionId, x.walkLinkId, x.position]),
    sorted(data.pedestrianSafeZones).map(x => [x.id, x.kind, x.center, x.radiusM]),
    data.yardAccess.requiredTruckActivationGate,
    [...data.yardAccess.operationalYardIds].sort(),
    data.migration.legacyStraightEdgeId,
  ];
}

export function createM5NavigationContract(
  graph: DistrictRoadGraph = M3_ROAD_GRAPH,
): M5NavigationContract {
  validateSource(graph);
  const pedestrianArcs = createPedestrianNavigation(graph).arcs;
  const walkLinkById = new Map(graph.sidewalkPaths.map(w => [w.id, w]));
  const walkingArcs: M5WalkArc[] = pedestrianArcs.map(arc => {
    const id = arc.id.startsWith("walk-forward:") ? arc.id.slice(13) :
      arc.id.startsWith("walk-reverse:") ? arc.id.slice(13) : "";
    const link = walkLinkById.get(id);
    if (!link) throw new Error(`Missing walking source link for ${arc.id}`);
    return {
      id: arc.id, sourceWalkLinkId: link.id, from: arc.from, to: arc.to,
      kind: link.kind, centerline: copyLine(arc.centerline),
      widthM: link.widthM, accessible: link.accessible, maxSpeedMps: arc.speedMps,
    };
  });
  const permittedTurns: M5PermittedTurn[] = [];
  for (const incoming of graph.lanes) {
    for (const outgoing of graph.lanes) {
      if (outgoing.from !== incoming.to || outgoing.edgeId === incoming.edgeId) continue;
      permittedTurns.push({
        id: `turn:${incoming.id}:${outgoing.id}`,
        junctionId: incoming.to,
        incomingLaneId: incoming.id,
        outgoingLaneId: outgoing.id,
        connector: "w06-curved", yieldPolicy: "w06-agent-owned",
      });
    }
  }
  idsUnique(permittedTurns, "permitted turn");
  idsUnique(walkingArcs, "directed walk arc");
  const draft: M5NavigationContract = {
    schemaVersion: "m5-navigation/1.0",
    sourceRoadGraphSchema: graph.schemaVersion,
    legacyNavigationSchema: "m31c-navigation/1.0",
    units: graph.units, coordinateSystem: graph.coordinateSystem,
    trafficHand: graph.trafficHand,
    revisionScope: "w05-navigation-data",
    revision: "",
    junctions: graph.nodes.map(n => ({
      id: n.id, position: copyPoint(n.position),
      junctionRadiusM: n.junctionRadius, control: "unspecified",
    })),
    roads: graph.edges.map(e => ({
      id: e.id, fromJunctionId: e.from, toJunctionId: e.to,
      roadClass: e.roadClass, widthM: e.widthM,
      shoulderM: e.shoulderM, speedMps: e.speedMps,
      centerline: copyLine(e.centerline),
    })),
    lanes: graph.lanes.map(l => ({
      id: l.id, roadId: l.edgeId, fromJunctionId: l.from,
      toJunctionId: l.to, direction: l.travelDirection,
      widthM: l.widthM, maxSpeedMps: l.maxSpeedMps,
      centerline: copyLine(l.centerline),
    })),
    permittedTurns,
    walkingArcs,
    crossings: graph.crossingNodes.map(c => ({
      id: c.id, junctionId: c.nodeId, walkLinkId: c.walkLinkId,
      position: copyPoint(c.position),
    })),
    pedestrianSafeZones: graph.pedestrianSafeZones.map(s => ({
      id: s.id, kind: s.kind, center: copyPoint(s.center), radiusM: s.radiusM,
    })),
    yardAccess: {
      operationalYardIds: [],
      requiredTruckActivationGate: "oriented-swept-vehicle-and-junction-validation",
    },
    migration: {
      preserveExistingIds: true,
      resetAgentProgressOnRevisionChange: true,
      reinitializeAgentPathLength: true,
      requireSafeSceneBoundary: true,
      legacyStraightEdgeId: graph.compatibility.legacyStraightEdgeId,
    },
  };
  return { ...draft, revision: createNavigationDataRevision(revisionProjection(draft)) };
}

export const M5_CITY_NAVIGATION = createM5NavigationContract();
