import type { BuildingPartSpec } from "@/lib/destruction";
import { getPartBounds, isDecorativeBeam, type PartBounds } from "@/lib/structuralSupport";
import type { LocalFractureSystem } from "./engine";
import { analyzePartContinuity, type ClusterContinuityInfo, type PartContinuityAnalysis } from "./continuity";

const bearing = new Set<BuildingPartSpec["kind"]>([
  "foundation", "column", "wall", "beam", "slab", "roof",
]);
const brittle = new Set<BuildingPartSpec["material"]>(["brick", "concrete", "stone", "tile"]);
export function boundsMayTouch(a: PartBounds, b: PartBounds, tolerance = 0.30): boolean {
  return a.min.every((min, axis) => min <= b.max[axis] + tolerance &&
    a.max[axis] + tolerance >= b.min[axis]);
}
function clusterBounds(part: BuildingPartSpec, cluster: ClusterContinuityInfo): PartBounds {
  return getPartBounds({ ...part, position: cluster.boundsPosition, scale: cluster.boundsScale });
}
export type IsolatedCluster = {
  part: BuildingPartSpec;
  chunkInfo: ClusterContinuityInfo;
  originalVolume: number;
};

/** Event-driven conservative orphan detection. A disconnected cluster can
 * remain fixed even when the overall part retains a load path. Only release
 * damaged brittle material with no possible remaining external bearing contact.
 * AABB overlap is deliberately treated as possible support, not proof of it.
 * No raycasts, no changes to capacities, no physics bodies created here.
 */
export function findIsolatedClusters(
  parts: readonly BuildingPartSpec[],
  system: LocalFractureSystem,
  damagedIds: ReadonlySet<string>,
  unavailableIds: ReadonlySet<string>,
  readContinuity: (id: string) => PartContinuityAnalysis =
    id => analyzePartContinuity(system.getState(id)),
): IsolatedCluster[] {
  const result: IsolatedCluster[] = [];
  if (damagedIds.size === 0) return result;
  const bounds = new Map<string, PartBounds>();
  const liveBounds = new Map<string, PartBounds[]>();
  const possible = parts.filter(part => bearing.has(part.kind) && !isDecorativeBeam(part) && !unavailableIds.has(part.id));
  for (const part of possible) bounds.set(part.id, getPartBounds(part));
  const surviving = (part: BuildingPartSpec): PartBounds[] => {
    const cached = liveBounds.get(part.id);
    if (cached) return cached;
    const value = system.hasPart(part.id) && damagedIds.has(part.id)
      ? readContinuity(part.id).clusters.map(cluster => clusterBounds(part, cluster))
      : [bounds.get(part.id)!];
    liveBounds.set(part.id, value);
    return value;
  };
  for (const part of possible) {
    if (part.kind === "foundation" || !brittle.has(part.material) ||
        !damagedIds.has(part.id) || !system.hasPart(part.id)) continue;
    const analysis = readContinuity(part.id);
    if (analysis.survivingRatio >= 1 - 1e-8 || analysis.survivingRatio <= 1e-8) continue;
    const original = bounds.get(part.id)!;
    const neighbors = possible.filter(other => other.id !== part.id &&
      boundsMayTouch(original, bounds.get(other.id)!));
    for (const cluster of analysis.clusters) {
      const box = clusterBounds(part, cluster);
      if (box.min[1] <= 0.18) continue; // actual ground contact
      const maybeAnchored = neighbors.some(other =>
        surviving(other).some(candidate => boundsMayTouch(box, candidate)));
      if (!maybeAnchored) result.push({part,chunkInfo:cluster,originalVolume:system.getState(part.id).originalVolume});
    }
  }
  return result;
}
