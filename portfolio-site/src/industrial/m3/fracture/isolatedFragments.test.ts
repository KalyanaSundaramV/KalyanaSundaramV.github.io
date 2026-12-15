import test from "node:test";
import assert from "node:assert/strict";
import type { BuildingPartSpec } from "@/lib/destruction";
import type { LocalFractureSystem } from "./engine";
import type { ClusterContinuityInfo, PartContinuityAnalysis } from "./continuity";
import { findIsolatedClusters } from "./isolatedFragments";

const wall: BuildingPartSpec = {
  id: "wall", kind: "wall", shape: "box", position: [0, 4, 0], scale: [2, 4, .3],
  rotation: [0, 0, 0], material: "brick", color: "#ab5537", level: 1, fragmentCount: 5,
};
const column: BuildingPartSpec = {
  ...wall, id: "column", kind: "column", position: [1, 3, 0],
  scale: [.4, 6, .4], material: "concrete",
};
const cluster = (part: BuildingPartSpec, y: number, height: number): ClusterContinuityInfo => ({
  clusterId: `${part.id}:island`, cellIds: [], volume: .5,
  touchesBottom: false, touchesTop: false, minWorldY: y - height / 2, maxWorldY: y + height / 2,
  centroidWorld: [part.position[0], y, 0],
  boundsPosition: [part.position[0], y, 0],
  boundsScale: [part.scale[0], height, part.scale[2]],
});
const analysis = (part: BuildingPartSpec, c: ClusterContinuityInfo): PartContinuityAnalysis => ({
  partId: part.id, survivingRatio: .2, isVerticalMember: true, isSpanningMember: false,
  severed: false, groundedTopY: c.maxWorldY, hasBottomToTopPath: false,
  hasSpanPath: false, minCrossSectionRatio: .2, clusters: [c],
  groundedClusterIds: [], detachedClusterIds: [c.clusterId],
});
// Geometry-only adapter test: no Rapier body or structural solver is fabricated.
const system = {
  hasPart: () => true,
  getState: () => ({ originalVolume: 2 }),
} as unknown as LocalFractureSystem;

test("a damaged neighbor's original full box must not keep a separated island fixed", () => {
  const readings = new Map([
    ["wall", analysis(wall, cluster(wall, 5.3, .6))],
    ["column", analysis(column, cluster(column, .7, 1.4))],
  ]);
  const result = findIsolatedClusters([wall, column], system, new Set(["wall", "column"]),
    new Set(), id => readings.get(id)!);
  assert.deepEqual(result.map(item => item.part.id), ["wall"]);
});
test("a plausible surviving bearing contact is retained", () => {
  const readings = new Map([["wall", analysis(wall, cluster(wall, 5.3, .6))]]);
  const result = findIsolatedClusters([wall, column], system, new Set(["wall"]),
    new Set(), id => readings.get(id)!);
  assert.equal(result.length, 0);
});
