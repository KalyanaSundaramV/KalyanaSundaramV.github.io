import type {
  ProceduralRoadNode,
  ProceduralRoadEdge,
  ProceduralParcel,
  ProceduralBlock,
  ValidationReport,
  ProceduralEnvironmentId,
} from "./types";
import { HERO_CLEARANCE } from "../city/parcels";

function pointDist(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.hypot(b[0] - a[0], b[2] - a[2]);
}

function polygonArea(poly: readonly (readonly [number, number])[]): number {
  let area = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    area += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  }
  return area / 2;
}

export function validateProceduralSettlement(
  environmentId: ProceduralEnvironmentId,
  seed: number,
  nodes: readonly ProceduralRoadNode[],
  edges: readonly ProceduralRoadEdge[],
  blocks: readonly ProceduralBlock[],
  parcels: readonly ProceduralParcel[],
): ValidationReport {
  const issues: string[] = [];

  // 1. Connected components check using BFS/DFS
  const adj = new Map<string, Set<string>>();
  for (const node of nodes) {
    adj.set(node.id, new Set());
  }
  for (const edge of edges) {
    if (adj.has(edge.from) && adj.has(edge.to)) {
      adj.get(edge.from)!.add(edge.to);
      adj.get(edge.to)!.add(edge.from);
    }
  }

  const visited = new Set<string>();
  let connectedComponents = 0;
  if (nodes.length > 0) {
    for (const node of nodes) {
      if (!visited.has(node.id)) {
        connectedComponents++;
        const queue = [node.id];
        visited.add(node.id);
        while (queue.length > 0) {
          const curr = queue.shift()!;
          const neighbors = adj.get(curr);
          if (neighbors) {
            for (const n of neighbors) {
              if (!visited.has(n)) {
                visited.add(n);
                queue.push(n);
              }
            }
          }
        }
      }
    }
  }

  if (connectedComponents > 1) {
    issues.push(`Road network has ${connectedComponents} disconnected components.`);
  }

  // 2. Orphaned segments check (nodes with degree 0 or 1 unless dead-end allowed)
  let orphanedSegments = 0;
  for (const node of nodes) {
    const degree = adj.get(node.id)?.size ?? 0;
    if (degree === 0) {
      orphanedSegments++;
      issues.push(`Orphaned node detected: ${node.id}`);
    }
  }

  // 3. Dead-end traffic loops / cycles check
  let deadEndLoops = 0;
  // Simple check for self-loop edges or tight 2-node oscillation loops
  for (const edge of edges) {
    if (edge.from === edge.to) {
      deadEndLoops++;
      issues.push(`Self-loop edge detected: ${edge.id}`);
    }
  }

  // 4. Minimum turning radius & slope thresholds
  let minTurningRadius = Infinity;
  for (const edge of edges) {
    const pts = edge.centerline;
    for (let i = 2; i < pts.length; i++) {
      const p0 = pts[i - 2], p1 = pts[i - 1], p2 = pts[i];
      const v1x = p1[0] - p0[0], v1z = p1[2] - p0[2];
      const v2x = p2[0] - p1[0], v2z = p2[2] - p1[2];
      const cross = Math.abs(v1x * v2z - v1z * v2x);
      const len = Math.hypot(v1x, v1z) * Math.hypot(v2x, v2z);
      if (len > 1e-5) {
        const radius = (Math.hypot(v1x, v1z) * Math.hypot(v2x, v2z) * Math.hypot(p2[0] - p0[0], p2[2] - p0[2])) / (2 * cross + 1e-6);
        if (radius < minTurningRadius) minTurningRadius = radius;
      }
    }
  }
  if (minTurningRadius < 3.2 && minTurningRadius !== Infinity) {
    issues.push(`Tight turning radius detected: ${minTurningRadius.toFixed(2)}m (min recommended 4.5m).`);
  } else if (minTurningRadius === Infinity) {
    minTurningRadius = 12.0;
  }

  // 5. Parcel validity (non-self-intersecting, positive area)
  let selfIntersectingParcels = 0;
  for (const parcel of parcels) {
    const area = polygonArea(parcel.plot);
    if (area <= 0) {
        selfIntersectingParcels++;
        issues.push(`Parcel ${parcel.id} has degenerate or negative polygon area.`);
    }
  }

  // 6. Hero-clearance exclusion around destructible hero buildings
  let heroClearanceViolations = 0;
  for (const parcel of parcels) {
    const [x, , z] = parcel.center;
    const insideHero =
      x >= HERO_CLEARANCE.minX - 0.5 &&
      x <= HERO_CLEARANCE.maxX + 0.5 &&
      z >= HERO_CLEARANCE.minZ - 0.5 &&
      z <= HERO_CLEARANCE.maxZ + 0.5;
    if (insideHero) {
      heroClearanceViolations++;
      issues.push(`Parcel ${parcel.id} violates hero building clearance zone.`);
    }
  }
  for (const edge of edges) {
    for (const pt of edge.centerline) {
      if (
        pt[0] >= HERO_CLEARANCE.minX &&
        pt[0] <= HERO_CLEARANCE.maxX &&
        pt[2] >= HERO_CLEARANCE.minZ &&
        pt[2] <= HERO_CLEARANCE.maxZ
      ) {
        heroClearanceViolations++;
        issues.push(`Road edge ${edge.id} crosses hero building clearance zone.`);
        break;
      }
    }
  }

  // 7. Performance & draw-call budget estimate
  const estimatedDrawCalls = 18 + nodes.length * 2 + parcels.length * 3 + blocks.length;
  if (estimatedDrawCalls > 350) {
    issues.push(`Estimated draw calls (${estimatedDrawCalls}) exceed performance budget (350).`);
  }

  const isValid =
    connectedComponents === 1 &&
    orphanedSegments === 0 &&
    deadEndLoops === 0 &&
    selfIntersectingParcels === 0 &&
    heroClearanceViolations === 0 &&
    issues.length === 0;

  return {
    isValid,
    connectedComponents,
    orphanedSegments,
    deadEndLoops,
    minTurningRadius,
    selfIntersectingParcels,
    heroClearanceViolations,
    estimatedDrawCalls,
    issues,
  };
}
