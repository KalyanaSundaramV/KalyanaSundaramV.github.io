import test from "node:test";
import assert from "node:assert/strict";
import { computeContinuousAgentPose, computeCorridorRetreat } from "./lifecycle";
import { scenePresets, createEnvironment } from "../../../lib/destruction";
import { summarizeWorldHorizon, horizonTerrainHeight } from "../environments/WorldHorizonKit";

test("Pedestrian and animal ping-pong motion is continuous with zero mid-route teleport snaps", () => {
  let prev = computeContinuousAgentPose({
    kind: "pedestrian",
    axis: "x",
    direction: 1,
    origin: 0,
    basePosition: [0, 0.3, 8.6],
    distance: 6.5,
    speed: 0.6,
    travelTime: 0,
    phaseSeed: 0.25,
  });

  // Step through 2 full ping-pong cycles at 0.05s increments
  for (let i = 1; i <= 500; i++) {
    const cur = computeContinuousAgentPose({
      kind: "pedestrian",
      axis: "x",
      direction: 1,
      origin: 0,
      basePosition: [0, 0.3, 8.6],
      distance: 6.5,
      speed: 0.6,
      travelTime: i * 0.05,
      phaseSeed: 0.25,
    });
    const stepDist = Math.hypot(cur.x - prev.x, cur.z - prev.z);
    assert.ok(
      stepDist < 0.35,
      `Detected pedestrian teleport jump of ${stepDist.toFixed(2)}m at tick ${i}`,
    );
    assert.equal(cur.edgeScale, 1);
    prev = cur;
  }
});

test("Vehicles smoothly scale down only at extended outer wrap endpoints", () => {
  const mid = computeContinuousAgentPose({
    kind: "vehicle",
    axis: "x",
    direction: 1,
    origin: 0,
    basePosition: [0, 0.38, 12.2],
    distance: 40,
    speed: 0.45,
    travelTime: 0,
    phaseSeed: 0.5,
  });
  assert.equal(mid.edgeScale, 1, "Mid-route vehicles must remain at full scale");

  const outerEdge = computeContinuousAgentPose({
    kind: "vehicle",
    axis: "x",
    direction: 1,
    origin: 0,
    basePosition: [0, 0.38, 12.2],
    distance: 40,
    speed: 0.45,
    travelTime: 0,
    phaseSeed: 0.005,
  });
  assert.ok(outerEdge.edgeScale < 0.5, "Vehicles at outer horizon wrap margin must fade smoothly");
});

test("Corridor retreat clamps pedestrians strictly inside their safe sidewalk/plaza zone", () => {
  const retreated = computeCorridorRetreat({
    x: 4.5,
    z: 8.8,
    origin: 2.0,
    baseX: 2.0,
    baseZ: 8.8,
    axis: "x",
    distance: 5.5,
    impactPoint: [3.2, 1.0, 0],
    reaction: 1,
    fallbackSign: 1,
  });
  assert.ok(retreated.x >= 2.0 - 5.5 && retreated.x <= 2.0 + 5.5);
  assert.ok(Math.abs(retreated.z - 8.8) <= 0.46, "Retreat must never push pedestrian into road lane");
});

test("Metro Core pedestrians are distributed across plazas/sidewalks and never walk on roads or rail", () => {
  const metro = scenePresets.find((s) => s.id === "metro")!;
  const layout = createEnvironment(metro);
  const peds = layout.props.filter((p) => p.kind === "pedestrian");
  assert.ok(peds.length >= 18, `Expected populated Metro pedestrians, got ${peds.length}`);

  const uniqueZ = new Set(peds.map((p) => Math.round(p.position[2] * 10) / 10));
  assert.ok(uniqueZ.size >= 5, "Metro pedestrians must be spread across multiple zones, not one single file");

  const hazardSurfaces = layout.surfaces.filter(
    (s) => s.kind === "road" || s.kind === "rail",
  );
  assert.ok(hazardSurfaces.length >= 4, "Expected Metro roads and rail surfaces");

  for (const ped of peds) {
    const [x, , z] = ped.position;
    for (const s of hazardSurfaces) {
      const halfX = s.scale[0] / 2;
      const halfZ = s.scale[2] / 2;
      const inside =
        x > s.position[0] - halfX + 0.15 &&
        x < s.position[0] + halfX - 0.15 &&
        z > s.position[2] - halfZ + 0.15 &&
        z < s.position[2] + halfZ - 0.15;
      assert.equal(
        inside,
        false,
        `Pedestrian ${ped.id} at (${x.toFixed(2)}, ${z.toFixed(2)}) overlaps ${s.kind} ${s.id}`,
      );
    }
  }
});

test("WorldHorizonKit uses sculpted continuous terrain and layered trees with zero sphere blobs (Industrial untouched)", () => {
  const village = summarizeWorldHorizon("village");
  assert.equal(village.usesSphereBlobs, false);
  assert.equal(village.usesSculptedTerrain, true);
  assert.ok(village.treeCount >= 40, `Expected dense Machiya woodland grove, got ${village.treeCount}`);
  assert.ok(village.distantBuildingCount >= 10, `Expected distant Machiya village silhouettes, got ${village.distantBuildingCount}`);

  const homestead = summarizeWorldHorizon("homestead");
  assert.equal(homestead.usesSphereBlobs, false);
  assert.equal(homestead.usesSculptedTerrain, true);
  assert.ok(homestead.treeCount >= 30);

  const civic = summarizeWorldHorizon("civic");
  assert.equal(civic.usesSphereBlobs, false);
  assert.ok(civic.distantBuildingCount >= 20);

  const metro = summarizeWorldHorizon("metro");
  assert.equal(metro.usesSphereBlobs, false);
  assert.ok(metro.distantBuildingCount >= 24);

  const industrial = summarizeWorldHorizon("industrial");
  assert.equal(industrial.usesSculptedTerrain, false);
  assert.equal(industrial.treeCount, 0);
  assert.equal(industrial.distantBuildingCount, 0);

  // Sculpted terrain stays flush at inner edge and rises smoothly into northern Machiya foothills
  assert.ok(horizonTerrainHeight("village", 0, -50, 50) <= 0);
  assert.ok(horizonTerrainHeight("village", 0, -140, 140) > 8);
});

test("Non-Industrial environments extend main road corridors continuously toward the horizon", () => {
  for (const id of ["homestead", "village", "civic", "metro"] as const) {
    const preset = scenePresets.find((s) => s.id === id)!;
    const layout = createEnvironment(preset);
    const maxRoadSpan = Math.max(
      ...layout.surfaces
        .filter((s) => s.kind === "road" || s.kind === "path")
        .map((s) => Math.max(s.scale[0], s.scale[2])),
    );
    assert.ok(
      maxRoadSpan >= 130,
      `Expected ${id} primary road/lane span >= 130m for horizon continuity, got ${maxRoadSpan.toFixed(1)}m`,
    );
  }
});
