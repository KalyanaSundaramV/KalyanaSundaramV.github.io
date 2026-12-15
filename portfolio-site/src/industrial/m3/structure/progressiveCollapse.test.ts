import test from "node:test";
import assert from "node:assert/strict";
import type { BuildingPartSpec } from "../../../lib/destruction";
import {
  boundedFragmentVelocity,
  classifyFailureOrigin,
  orderProgressiveFailures,
  resolveCollapseDirection,
  isCoherentFrameMember,
} from "./progressiveCollapse";
import { SimTickScheduler } from "./compoundCluster";
import { LocalFractureSystem } from "../fracture/engine";
import { isFractureEligiblePart, isIndustrialFractureEligiblePart, toFracturePart } from "../fracture/adapter";
import { DebrisPool } from "../fracture/debris";
import type { DebrisDescriptor } from "../fracture/types";

const makePart = (id: string, x: number, y: number, z: number, kind: BuildingPartSpec["kind"] = "wall"): BuildingPartSpec => ({
  id, kind, shape: "box", position: [x, y, z],
  scale: [2, 2, 0.3], rotation: [0, 0, 0], material: "brick", color: "#ab5537",
  level: Math.max(0, Math.floor(y / 3)), fragmentCount: 5,
});
const pieces = [
  makePart("left-top", -3, 7, 0), makePart("left-bottom", -3, 3, 0),
  makePart("right-top", 3, 7, 0), makePart("right-bottom", 3, 3, 0),
];
test("overturning collapse sheds upper members on failed side before far side", () => {
  assert.deepEqual(orderProgressiveFailures(pieces, [-1, 0]).map(p => p.id),
    ["left-top", "left-bottom", "right-top", "right-bottom"]);
});
test("base-origin failure sheds lower bearing members before upper slabs and roof", () => {
  const stack = [
    makePart("roof", -3, 10, 0, "roof"),
    makePart("upper-wall", -3, 6, 0, "wall"),
    makePart("base-col", -3, 1.5, 0, "column"),
    makePart("base-trim", -3, 1.5, 0, "detail"),
  ];
  const mode = classifyFailureOrigin(stack, 1.2, true);
  assert.equal(mode, "base");
  const ordered = orderProgressiveFailures(stack, [-1, 0], { originY: 1.2, mode }).map(p => p.id);
  assert.equal(ordered[0], "base-col");
  assert.ok(ordered.indexOf("base-col") < ordered.indexOf("upper-wall"));
  assert.ok(ordered.indexOf("upper-wall") < ordered.indexOf("roof"));
  assert.ok(ordered.indexOf("base-col") < ordered.indexOf("base-trim"));
});
test("mid-floor origin sheds local floor first, then upper dependent floors, then roof", () => {
  const stack = [
    makePart("roof", 0, 11, 0, "roof"),
    makePart("floor-2", 0, 8.2, 0, "wall"),
    makePart("floor-1", 0, 5.5, 0, "wall"),
    makePart("floor-0", 0, 1.5, 0, "column"),
  ];
  const mode = classifyFailureOrigin(stack, 5.5, false);
  assert.equal(mode, "mid");
  const ordered = orderProgressiveFailures(stack, null, { originY: 5.5, mode }).map(p => p.id);
  assert.equal(ordered[0], "floor-1");
  assert.ok(ordered.indexOf("floor-2") < ordered.indexOf("roof"));
});
test("roof-origin failure sheds top members first", () => {
  const stack = [
    makePart("base", 0, 1.5, 0, "wall"),
    makePart("mid", 0, 5.5, 0, "wall"),
    makePart("roof", 0, 9.5, 0, "roof"),
  ];
  const mode = classifyFailureOrigin(stack, 9.2, false);
  assert.equal(mode, "roof");
  const ordered = orderProgressiveFailures(stack, null, { originY: 9.2, mode }).map(p => p.id);
  assert.equal(ordered[0], "roof");
});
test("right, front and rear forecasts reverse the release order", () => {
  assert.equal(orderProgressiveFailures(pieces, [1, 0])[0].id, "right-top");
  const depth = [makePart("front", 0, 7, 3), makePart("rear", 0, 7, -3)];
  assert.equal(orderProgressiveFailures(depth, [0, 1])[0].id, "front");
  assert.equal(orderProgressiveFailures(depth, [0, -1])[0].id, "rear");
});
test("solver direction takes priority over strike direction", () => {
  assert.deepEqual(resolveCollapseDirection([-2, 0], [0, 0, 0], [4, 0, 0]), [-1, 0]);
  assert.deepEqual(resolveCollapseDirection(null, [0, 0, 0], [0, 3, -2]), [0, -1]);
  assert.equal(resolveCollapseDirection(null, [0, 0, 0], [0, 3, 0]), null);
});
test("structural rubble has no artificial launch and blast velocity is bounded", () => {
  assert.deepEqual(boundedFragmentVelocity([1, 1, 1], .01, "gravity"), [0, 0, 0]);
  const tiny = boundedFragmentVelocity([1, 0, 0], .01, "blast");
  const large = boundedFragmentVelocity([1, 0, 0], 2, "blast");
  assert.ok(Math.hypot(...tiny) <= 2.7 && Math.hypot(...large) < 1);
  assert.equal(tiny[1], 0);
  assert.deepEqual(boundedFragmentVelocity([NaN, 0, 0], 1, "blast"), [0, 0, 0]);
});
test("brick, concrete slabs and glazing never qualify as full-shape frame members", () => {
  assert.equal(isCoherentFrameMember(pieces[0]), false);
  assert.equal(isCoherentFrameMember({ ...pieces[0], kind: "slab", material: "concrete" }), false);
  assert.equal(isCoherentFrameMember({ ...pieces[0], kind: "beam", material: "steel" }), true);
});
test("scheduler bounds release work per frame and preserves queued jobs on pause", () => {
  const scheduler = new SimTickScheduler();
  const seen: number[] = [];
  for (let i = 0; i < 5; i++) scheduler.schedule(String(i), 0.1, () => seen.push(i));
  assert.equal(scheduler.advance(.1, 0, 2), 0);
  assert.equal(scheduler.advance(.1, 1, 2), 2);
  assert.deepEqual(seen, [0, 1]);
  assert.equal(scheduler.pendingCount, 3);
  scheduler.advance(.1, 1, 2);
  scheduler.advance(.1, 1, 2);
  assert.deepEqual(seen, [0, 1, 2, 3, 4]);
  scheduler.reset();
  assert.equal(scheduler.pendingCount, 0);
});
test("only the opt-in Industrial box roof uses the fracture grid", () => {
  const roof: BuildingPartSpec = { ...pieces[0], kind: "roof", material: "concrete" };
  assert.equal(isFractureEligiblePart(roof), false);
  assert.equal(isIndustrialFractureEligiblePart(roof), true);
  assert.equal(toFracturePart(roof, undefined, true).kind, "roof");
  assert.equal(isIndustrialFractureEligiblePart({ ...roof, shape: "roof" }), false);
});
test("crumbling a previously damaged wall removes only surviving volume in two passes", () => {
  const wall = makePart("test-wall", 0, 5, 0);
  const system = new LocalFractureSystem({ gravityFirst: true, budget: "high" });
  system.registerPart(toFracturePart(wall));
  system.requestFracture({ partId: wall.id, position: [0, 5, .15], direction: [0, 0, -1],
    radius: .9, energy: 130, toolId: "dynamite" });
  const before = system.getState(wall.id);
  assert.ok(before.survivingVolume > 0);
  const first = system.crumbleUnsupportedPart(wall.id, [-1, 0], .38);
  assert.ok(first.removedVolume > 0 && first.structuralIntegrityChanges.after > 0);
  const final = system.crumbleUnsupportedPart(wall.id, [-1, 0], 1);
  assert.ok(Math.abs(final.structuralIntegrityChanges.after) < 1e-8);
  assert.ok(Math.abs(first.removedVolume + final.removedVolume - before.survivingVolume) < 1e-6);
  assert.ok([...first.debris, ...final.debris].every(d => d.launchVelocity?.every(v => v === 0)));
  assert.equal(system.getSurvivingClusters(wall.id).length, 0);
  system.reset();
  assert.equal(system.debrisPool.visibleInstanceCount, 0);
  assert.ok(Math.abs(system.getState(wall.id).survivingVolume - before.originalVolume) < 1e-6);
});
function descriptor(id: string, volume: number): DebrisDescriptor {
  return { id, partId: "wall", material: "brick", shape: "chunk", position: [0, 5, 0],
    rotation: [0, 0, 0], size: [.3, .3, .3], impulse: [0, 0, 0],
    launchVelocity: [0, 0, 0], volume };
}
test("overflow chips retain a visual fall and do not evict live physical shards", () => {
  const pool = new DebrisPool("low", true);
  pool.add(Array.from({length: 14}, (_, i) => descriptor(String(i), 1)));
  pool.add([descriptor("new-heavy", 2)]);
  const snapshot = pool.snapshot();
  assert.equal(snapshot.active.length, 14);
  assert.equal(snapshot.active.some(d => d.id === "new-heavy"), false);
  const overflow = snapshot.passive.find(d => d.id === "new-heavy");
  assert.ok(overflow?.visualFlight);
  assert.equal(overflow.position[1], 5);
  pool.tick(.1);
  assert.ok(pool.visualTime > 0);
  pool.clear();
  assert.equal(pool.visibleInstanceCount, 0);
  assert.equal(pool.visualTime, 0);
});
