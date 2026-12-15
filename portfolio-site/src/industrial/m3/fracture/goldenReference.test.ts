import test from "node:test";
import assert from "node:assert/strict";
import { LocalFractureSystem } from "./engine";
import { createScar, getChipProfile, isBrittleMaterial } from "./chips";
import { toFracturePart } from "./adapter";
import { AgentsController } from "../agents/controller";
import type { RoadGraph, AgentSpec } from "../agents/types";
import type { BuildingPartSpec } from "../../../lib/destruction";
import type { FractureCell } from "./types";

const makeWall = (id: string, material: BuildingPartSpec["material"], x = 0): BuildingPartSpec => ({
  id,
  kind: "wall",
  shape: "box",
  position: [x, 2, 0],
  scale: [4, 3, 0.3],
  rotation: [0, 0, 0],
  material,
  color: "#9a5d47",
  level: 0,
  fragmentCount: 8,
});

test("brittle masonry spalls use irregular angular polygons rather than circular honeycomb rings", () => {
  const baseCell = (id: string): FractureCell => ({
    id,
    row: 0,
    column: 0,
    polygon: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]],
    center: [0, 0],
    area: 1,
    fullVolume: 0.3,
    damage: 0.48,
    stage: "cracked",
    dentSide: 1,
  });
  const brickCell = baseCell("b1");
  brickCell.scar = createScar(brickCell, [0.1, 0.05], [1, 0], "brick", 7);
  const brickChip = getChipProfile(brickCell);
  assert.ok(isBrittleMaterial("brick"));
  assert.ok(brickChip && brickChip.contour.length >= 5 && brickChip.contour.length <= 6);

  const concreteCell = baseCell("c1");
  concreteCell.scar = createScar(concreteCell, [-0.1, 0.05], [0, 1], "concrete", 11);
  const concreteChip = getChipProfile(concreteCell);
  assert.ok(isBrittleMaterial("concrete"));
  assert.ok(concreteChip && concreteChip.contour.length >= 5 && concreteChip.contour.length <= 6);

  // Steel retains smooth 8-vertex ductile denting
  const steelCell = baseCell("s1");
  steelCell.scar = createScar(steelCell, [0, 0], [1, 0], "steel", 3);
  const steelChip = getChipProfile(steelCell);
  assert.equal(isBrittleMaterial("steel"), false);
  assert.ok(steelChip && steelChip.contour.length === 8 && !steelChip.through);
});

test("dynamite produces visibly wider multi-cell breach than localized hammer while conserving volume", () => {
  const wallA = makeWall("wall-hammer", "brick");
  const wallB = makeWall("wall-dynamite", "brick");
  const sys = new LocalFractureSystem({ gravityFirst: true, budget: "high" });
  sys.registerParts([toFracturePart(wallA, undefined, true), toFracturePart(wallB, undefined, true)]);

  const hammerRes = sys.requestFracture({
    partId: wallA.id,
    position: [0, 2, 0.15],
    direction: [0, 0, -1],
    radius: 1.05,
    energy: 150,
    toolId: "hammer",
  });
  const dynRes = sys.requestFracture({
    partId: wallB.id,
    position: [0, 2, 0.15],
    direction: [0, 0, -1],
    radius: 3.45,
    energy: 360,
    toolId: "dynamite",
  });

  assert.ok(dynRes.removedVolume > hammerRes.removedVolume * 1.5,
    `Expected dynamite removedVolume (${dynRes.removedVolume}) > 1.5x hammer (${hammerRes.removedVolume})`);
  const dynRemoved = sys.getState(wallB.id).cells.filter(c => c.stage === "removed").length;
  const hammerRemoved = sys.getState(wallA.id).cells.filter(c => c.stage === "removed").length;
  assert.ok(dynRemoved > hammerRemoved, `Expected dynamite removed (${dynRemoved}) > hammer (${hammerRemoved})`);
  assert.ok(dynRes.damagedCells.length > hammerRes.damagedCells.length);
  const ledger = sys.getLedger();
  assert.ok(Math.abs(ledger.originalVolume - (ledger.survivingVolume + ledger.generatedDebrisVolume + ledger.dustVolume)) < 1e-6);
  assert.ok(ledger.generatedDebrisVolume > 0 && ledger.dustVolume > 0);

  sys.reset();
  assert.equal(sys.getState(wallB.id).removedVolume, 0);
  assert.equal(sys.getLedger().dustVolume, 0);
  assert.equal(sys.debrisPool.visibleInstanceCount, 0);
});

test("pedestrians emit varied dust/dirt dialogue with no smoke commentary, deduplicate event IDs, and prioritize danger retreat", () => {
  const graph: RoadGraph = {
    coordinateSystem: "three-world-xz",
    lanes: [],
    sidewalks: [
      { id: "walk:+", kind: "sidewalk", width: 2, points: [[-10, 0, 8], [10, 0, 8]], next: ["walk:-"] },
      { id: "walk:-", kind: "sidewalk", width: 2, points: [[10, 0, 8], [-10, 0, 8]], next: ["walk:+"] },
    ],
    crossings: [],
    intersections: [],
    obstacles: [],
  };
  const specs: AgentSpec[] = [
    { id: "ped-1", kind: "pedestrian", edgeId: "walk:+", progress: 4 },
    { id: "ped-2", kind: "pedestrian", edgeId: "walk:+", progress: 7 },
    { id: "ped-3", kind: "pedestrian", edgeId: "walk:+", progress: 11 },
  ];
  const controller = new AgentsController(graph, specs, "high");
  controller.tick(0.2);
  const peds = controller.getSnapshots().filter(a => a.kind === "pedestrian");
  assert.equal(peds.length, 3);
  const targetPos = peds[0].position;

  // Dispatch visible dust cloud with event ID; same ID dispatched twice must deduplicate.
  let listenerCount = 0;
  controller.onEvent(() => { listenerCount++; });
  controller.dispatch({ id: "dust-1", type: "dust", position: targetPos, radius: 14, severity: 0.7 });
  controller.dispatch({ id: "dust-1", type: "dust", position: targetPos, radius: 14, severity: 0.7 });
  assert.equal(listenerCount, 1);

  const afterDust = controller.getSnapshots().filter(a => a.kind === "pedestrian" && a.callout);
  assert.equal(afterDust.length, 3);
  for (const ped of afterDust) {
    assert.ok(!/smoke|fire|burn/i.test(ped.callout!), `Unexpected smoke wording: ${ped.callout}`);
  }
  // Distinct pedestrians near the same dust cloud receive varied dust lines.
  const distinctLines = new Set(afterDust.map(p => p.callout));
  assert.ok(distinctLines.size >= 2);

  // Collapse danger outranks dust and sets danger callout immediately.
  controller.dispatch({ id: "collapse-1", type: "collapse", position: targetPos, radius: 14, severity: 0.95 });
  const pedAfterCollapse = controller.getSnapshot(peds[0].id);
  assert.ok(pedAfterCollapse?.callout);
  assert.ok(["🏃 I'm outta here!", "😳 That was close!", "💥 What a crash!"].includes(pedAfterCollapse!.callout!));

  // Follow-up dust event must not overwrite active collapse danger callout.
  controller.dispatch({ id: "dust-2", type: "dust", position: targetPos, radius: 14, severity: 0.8 });
  const pedStillDanger = controller.getSnapshot(peds[0].id);
  assert.equal(pedStillDanger?.callout, pedAfterCollapse?.callout);
});
