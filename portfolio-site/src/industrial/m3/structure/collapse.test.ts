import test from "node:test";
import assert from "node:assert/strict";
import { createLegacyBuilding, scenePresets, type BuildingPartSpec } from "../../../lib/destruction";
import {
  analyzeDependentFailures,
  analyzeStructuralSupport,
  collapseWaves,
  isDecorativeBeam,
} from "../../../lib/structuralSupport";
import {
  LocalFractureSystem,
  analyzePartContinuity,
  isFractureEligiblePart,
  toFracturePart,
} from "../fracture";
import { StructuralReliability } from "./reliability";
import { withHeroInteriors } from "./heroInterior";

function buildingFor(id: (typeof scenePresets)[number]["id"]): BuildingPartSpec[] {
  const scene = scenePresets.find((preset) => preset.id === id)!;
  return withHeroInteriors(scene, createLegacyBuilding(scene));
}

function combinedFailure(
  sceneId: (typeof scenePresets)[number]["id"],
  parts: BuildingPartSpec[],
  failedIds: ReadonlySet<string>,
  severedCutTopY: ReadonlyMap<string, number> = new Map(),
): BuildingPartSpec[] {
  if (sceneId === "industrial") {
    const reliability = new StructuralReliability(parts);
    const res = reliability.analyze(failedIds, new Map(), severedCutTopY);
    const ids = new Set(res.unsupportedIds);
    return parts.filter((p) => ids.has(p.id));
  }
  const geo = analyzeStructuralSupport(parts, failedIds, severedCutTopY);
  const dep = analyzeDependentFailures(parts, failedIds, geo, severedCutTopY);
  return Array.from(new Map([...geo, ...dep].map((p) => [p.id, p])).values());
}

test("legacy V14 fixture buildings across all five environments remain 100% supported", () => {
  for (const preset of scenePresets) {
    const parts = buildingFor(preset.id);
    const unsupported = combinedFailure(preset.id, parts, new Set());
    assert.equal(
      unsupported.length,
      0,
      `Expected undamaged ${preset.id} to have 0 unsupported parts, got ${unsupported.map((p) => p.id).join(", ")}`,
    );
  }
});

test("light non-critical window and trim damage leaves legacy V14 fixture buildings standing", () => {
  for (const preset of scenePresets) {
    const parts = buildingFor(preset.id);
    const lightTargets = parts
      .filter((p) => p.kind === "window" || p.kind === "door")
      .slice(0, 2);
    if (!lightTargets.length) continue;
    const failed = new Set(lightTargets.map((p) => p.id));
    const unsupported = combinedFailure(preset.id, parts, failed);
    const heavyCollapses = unsupported.filter(
      (p) => p.kind !== "window" && p.kind !== "door" && p.kind !== "detail",
    );
    assert.equal(
      heavyCollapses.length,
      0,
      `Expected light glazing/door damage on ${preset.id} not to trigger heavy collapse, got ${heavyCollapses.map((p) => p.id).join(", ")}`,
    );
  }
});

test("analyzePartContinuity detects mid-height cuts even when >80% volume survives, while ignoring small localized holes", () => {
  const column: BuildingPartSpec = {
    id: "test-col-tall",
    kind: "column",
    shape: "box",
    position: [3.2, 5.5, 3.0],
    scale: [0.5, 10.0, 0.5],
    rotation: [0, 0, 0],
    color: "#888888",
    material: "concrete",
    level: 3,
    fragmentCount: 3,
  };
  const wall: BuildingPartSpec = {
    id: "test-wall-wide",
    kind: "wall",
    shape: "box",
    position: [3.2, 3.5, 0],
    scale: [6.0, 6.0, 0.4],
    rotation: [0, 0, 0],
    color: "#996655",
    material: "brick",
    level: 2,
    fragmentCount: 4,
  };

  const sys = new LocalFractureSystem({ budget: "medium" });
  sys.registerParts([toFracturePart(column), toFracturePart(wall)]);

  // Blast mid-height of tall narrow column -> >8% volume remains, but bottom-to-top load path is cut.
  for (let i = 0; i < 6; i++) {
    sys.applyImpact({
      partId: column.id,
      position: [3.2, 5.5, 3.25],
      direction: [0, 0, -1],
      radius: 1.0,
      energy: 140,
      toolId: "dynamite",
    });
  }
  const colAnalysis = analyzePartContinuity(sys.getState(column.id));
  assert.ok(colAnalysis.survivingRatio > 0.5, `Expected >50% volume surviving on cut column, got ${colAnalysis.survivingRatio}`);
  assert.equal(colAnalysis.severed, true);
  assert.equal(colAnalysis.hasBottomToTopPath, false);
  assert.ok(Number.isFinite(colAnalysis.groundedTopY));
  assert.ok(colAnalysis.groundedTopY < 5.5, `Expected groundedTopY below cut (5.5), got ${colAnalysis.groundedTopY}`);
  assert.equal(colAnalysis.detachedClusterIds.length, 1);

  // Small single hole in center of 6m wide wall keeps continuous path around it.
  for (let i = 0; i < 3; i++) {
    sys.applyImpact({
      partId: wall.id,
      position: [3.2, 3.5, 0.2],
      direction: [0, 0, -1],
      radius: 0.9,
      energy: 95,
      toolId: "hammer",
    });
  }
  const wallHole = analyzePartContinuity(sys.getState(wall.id));
  assert.equal(wallHole.severed, false, "Single small hole in wide wall should not sever vertical continuity");
  assert.equal(wallHole.hasBottomToTopPath, true);

  // Now slice horizontally across the entire mid-height of the wall.
  for (const x of [0.7, 1.8, 3.2, 4.6, 5.7]) {
    for (let hit = 0; hit < 4; hit++) {
      sys.applyImpact({
        partId: wall.id,
        position: [x, 3.5, 0.2],
        direction: [0, 0, -1],
        radius: 1.1,
        energy: 145,
        toolId: "dynamite",
      });
    }
  }
  const wallCut = analyzePartContinuity(sys.getState(wall.id));
  assert.equal(wallCut.severed, true, "Horizontal cut across whole wide wall width must sever continuity");
  assert.equal(wallCut.hasBottomToTopPath, false);
  assert.ok(wallCut.detachedClusterIds.length >= 1);
});

test("industrial: cutting middle height of columns and mid-storey masonry drops upper floors & roof while lower slabs remain", () => {
  const parts = buildingFor("industrial");
  const sys = new LocalFractureSystem({ budget: "medium" });
  sys.registerParts(parts.filter(isFractureEligiblePart).map((p) => toFracturePart(p)));

  const cutY = 6.0; // Mid-building cut above floor 0..1 slabs
  const severed = new Map<string, number>();
  for (const col of parts.filter((p) => p.kind === "column")) {
    for (let i = 0; i < 6; i++) {
      sys.applyImpact({
        partId: col.id,
        position: [col.position[0], cutY, col.position[2]],
        direction: [0, 0, -1],
        radius: 1.2,
        energy: 160,
        toolId: "plasma",
      });
    }
    const analysis = analyzePartContinuity(sys.getState(col.id));
    if (analysis.severed) severed.set(col.id, analysis.groundedTopY);
  }
  // Remove middle-storey masonry walls around y ~ 4..7m.
  const midWalls = parts.filter(
    (p) => p.kind === "wall" && p.position[1] >= 4.2 && p.position[1] <= 7.2,
  );
  const failed = new Set(midWalls.map((p) => p.id));

  const unsupported = combinedFailure("industrial", parts, failed, severed);
  const roofParts = parts.filter((p) => p.kind === "roof");
  const topSlabs = parts.filter((p) => p.kind === "slab" && p.position[1] > cutY);
  const lowSlabs = parts.filter((p) => p.kind === "slab" && p.position[1] < 4.0);

  for (const r of roofParts) {
    assert.ok(unsupported.some((u) => u.id === r.id), "Industrial roof must collapse when mid columns & mid walls are cut");
  }
  for (const s of topSlabs) {
    assert.ok(unsupported.some((u) => u.id === s.id), "Industrial upper slab above cut must collapse");
  }
  for (const s of lowSlabs) {
    assert.ok(!unsupported.some((u) => u.id === s.id), "Industrial lower slab below mid-cut should remain standing");
  }
});

test("metro: severing middle storey of central core and middle corner columns collapses upper tower storeys", () => {
  const parts = buildingFor("metro");
  const core = parts.find((p) => p.kind === "wall")!;
  const midFloorLevel = 5;
  const cutY = core.position[1]; // mid-height of the tower core

  const sys = new LocalFractureSystem({ budget: "medium" });
  sys.registerPart(toFracturePart(core));
  // Metro core's wide plane is (Y, Z) with X as thickness (2.22m x 15.28m x 2.54m).
  for (const dz of [-0.95, 0, 0.95]) {
    for (let hit = 0; hit < 6; hit++) {
      sys.applyImpact({
        partId: core.id,
        position: [core.position[0] + 1.05, cutY, core.position[2] + dz],
        direction: [-1, 0, 0],
        radius: 1.5,
        energy: 170,
        toolId: "dynamite",
      });
    }
  }
  const coreContinuity = analyzePartContinuity(sys.getState(core.id));
  assert.equal(coreContinuity.severed, true, "Metro central core should be severed across middle cut");

  const severed = new Map<string, number>([[core.id, coreContinuity.groundedTopY]]);
  const failed = new Set(
    parts
      .filter((p) => p.kind === "column" && p.level === midFloorLevel)
      .map((p) => p.id),
  );

  const unsupported = combinedFailure("metro", parts, failed, severed);
  const upperSlabs = parts.filter((p) => p.kind === "slab" && p.level >= midFloorLevel + 1);
  const roof = parts.find((p) => p.kind === "roof")!;
  const groundSlab = parts.find((p) => p.kind === "slab" && p.level === 0)!;

  for (const s of upperSlabs) {
    assert.ok(unsupported.some((u) => u.id === s.id), `Expected metro upper slab level ${s.level} to collapse`);
  }
  assert.ok(unsupported.some((u) => u.id === roof.id), "Expected metro roof to collapse");
  assert.ok(!unsupported.some((u) => u.id === groundSlab.id), "Expected metro ground slab to stay standing");

  const waves = collapseWaves(parts, failed, unsupported);
  assert.ok(waves.length >= 1, "Expected staggered collapse waves");

  // Also check asymmetric front+core failure with only rear corner columns surviving:
  const frontAndCoreFailed = new Set([
    core.id,
    ...parts
      .filter((p) => p.kind === "column" && p.level === midFloorLevel && p.position[2] > 0)
      .map((p) => p.id),
  ]);
  const asymUnsupported = combinedFailure("metro", parts, frontAndCoreFailed);
  assert.ok(
    asymUnsupported.some((u) => u.id === roof.id),
    "2D cantilever check must drop upper slabs/roof when front and center supports are gone",
  );
});

test("civic: cutting middle height of brick walls and removing portico support collapses upper facade & roof", () => {
  const parts = buildingFor("civic");
  const sys = new LocalFractureSystem({ budget: "medium" });
  sys.registerParts(parts.filter(isFractureEligiblePart).map((p) => toFracturePart(p)));

  const cutY = 4.4;
  const severed = new Map<string, number>();
  // Cut middle height of full-height box walls (rear & sides)
  for (const w of parts.filter((p) => p.kind === "wall" && p.scale[1] > 5.0)) {
    const lenAxis = w.scale[0] >= w.scale[2] ? 0 : 2;
    const span = w.scale[lenAxis];
    const steps = Math.max(2, Math.ceil(span / 1.5));
    for (let i = 0; i < steps; i++) {
      const offset = -span * 0.4 + (span * 0.8 * i) / Math.max(1, steps - 1);
      const pos: [number, number, number] = [...w.position];
      pos[1] = cutY;
      pos[lenAxis] += offset;
      for (let hit = 0; hit < 5; hit++) {
        sys.applyImpact({
          partId: w.id,
          position: pos,
          direction: [0, 0, -1],
          radius: 1.4,
          energy: 170,
          toolId: "dynamite",
        });
      }
    }
    const analysis = analyzePartContinuity(sys.getState(w.id));
    if (analysis.severed) severed.set(w.id, analysis.groundedTopY);
  }
  // Fail mid-front masonry & columns so front upper facade + pediment also lose load path.
  const failed = new Set(
    parts
      .filter((p) => (p.kind === "column") || (p.kind === "wall" && p.level === 1))
      .map((p) => p.id),
  );

  const unsupported = combinedFailure("civic", parts, failed, severed);
  const roofs = parts.filter((p) => p.kind === "roof");
  for (const roof of roofs) {
    assert.ok(unsupported.some((u) => u.id === roof.id), "Expected civic roofs & pediment to collapse");
  }
});

test("village (Machiya): lattice trim beams do not levitate upper walls/roof when middle/ground walls & posts are cut", () => {
  const parts = buildingFor("village");
  const decorative = parts.filter(isDecorativeBeam);
  assert.ok(decorative.length >= 4, "Expected Machiya decorative lattice beams to be detected");

  const sys = new LocalFractureSystem({ budget: "medium" });
  sys.registerParts(parts.filter(isFractureEligiblePart).map((p) => toFracturePart(p)));

  const cutY = 3.5;
  const severed = new Map<string, number>();
  // Sever full-height side/rear walls and full-height front vertical posts around y = 3.5m.
  for (const p of parts.filter(
    (part) => (part.kind === "wall" || part.kind === "beam") && part.scale[1] > 4.0,
  )) {
    for (let hit = 0; hit < 6; hit++) {
      sys.applyImpact({
        partId: p.id,
        position: [p.position[0], cutY, p.position[2]],
        direction: [0, 0, -1],
        radius: 1.5,
        energy: 170,
        toolId: "dynamite",
      });
    }
    const analysis = analyzePartContinuity(sys.getState(p.id));
    if (analysis.severed) severed.set(p.id, analysis.groundedTopY);
  }

  const unsupported = combinedFailure("village", parts, new Set(), severed);
  const roofs = parts.filter((p) => p.kind === "roof");
  const upperFrontWalls = parts.filter((p) => p.kind === "wall" && p.level === 4);

  for (const r of roofs) {
    assert.ok(unsupported.some((u) => u.id === r.id), "Expected Machiya roof slopes to collapse");
  }
  for (const w of upperFrontWalls) {
    assert.ok(unsupported.some((u) => u.id === w.id), "Expected Machiya upper walls above cut to collapse");
  }
});

test("homestead (Rural): severing ground/middle walls collapses upper roof and beams", () => {
  const parts = buildingFor("homestead");
  const sys = new LocalFractureSystem({ budget: "medium" });
  sys.registerParts(parts.filter(isFractureEligiblePart).map((p) => toFracturePart(p)));

  const cutY = 2.4;
  const severed = new Map<string, number>();
  for (const sideWall of parts.filter((p) => p.kind === "wall" && p.scale[1] > 3.5)) {
    for (let hit = 0; hit < 5; hit++) {
      sys.applyImpact({
        partId: sideWall.id,
        position: [sideWall.position[0], cutY, sideWall.position[2]],
        direction: [-1, 0, 0],
        radius: 1.4,
        energy: 160,
        toolId: "dynamite",
      });
    }
    const analysis = analyzePartContinuity(sys.getState(sideWall.id));
    if (analysis.severed) severed.set(sideWall.id, analysis.groundedTopY);
  }

  const failed = new Set(
    parts
      .filter((p) => (p.kind === "wall" && p.level === 1 && p.scale[1] <= 3.5) || p.kind === "column")
      .map((p) => p.id),
  );

  const unsupported = combinedFailure("homestead", parts, failed, severed);
  const roofs = parts.filter((p) => p.kind === "roof");
  for (const roof of roofs) {
    assert.ok(unsupported.some((u) => u.id === roof.id), "Expected Rural roof panels to collapse when supports are removed");
  }
});
