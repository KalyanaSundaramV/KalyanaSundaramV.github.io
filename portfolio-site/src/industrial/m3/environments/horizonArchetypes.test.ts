import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HORIZON_ARCHETYPES,
  HorizonArchetypeRegistry,
  compileHorizonArchetype,
  sharedHorizonArchetypeRegistry,
} from "./horizonArchetypes";
import {
  inspectHorizonBuildings,
  inspectHorizonGroundPatches,
  summarizeWorldHorizon,
} from "./WorldHorizonKit";
import { ModularAssetRegistry } from "@/industrial/m3/assets/modularRegistry";
import { createEnvironment, scenePresets } from "@/lib/destruction";

test("each non-industrial environment defines 6 distinct richly detailed architectural silhouettes with glazing, trim, and accent layers", () => {
  for (const env of ["homestead", "village", "civic", "metro"] as const) {
    const specs = sharedHorizonArchetypeRegistry.listForEnvironment(env);
    assert.ok(specs.length >= 6, `${env} should have >= 6 distinct building archetypes (found ${specs.length})`);
    const footprints = new Set(specs.map((s) => s.footprint));
    const roofs = new Set(specs.map((s) => s.roofProfile));
    assert.ok(footprints.size >= 5, `${env} should vary building footprints (found ${[...footprints].join(", ")})`);
    assert.ok(roofs.size >= 3, `${env} should vary roof profiles (found ${[...roofs].join(", ")})`);

    for (const spec of specs) {
      assert.ok(spec.parts.length >= 16, `${spec.id} should be richly articulated with windows/trims/roofs, not a simple box (${spec.parts.length} parts)`);
      assert.equal(spec.lodRetention.preservesSilhouetteAtFarLod, true);
      assert.equal(spec.lodRetention.preservesRoofProfile, true);
      assert.equal(spec.lodRetention.preservesFacadeTexture, true);

      const compiled = compileHorizonArchetype(spec);
      assert.ok(compiled.wallGeometry.getAttribute("position").count > 36, `${spec.id} wall geometry should merge multiple volumes`);
      assert.ok(compiled.roofGeometry.getAttribute("position").count >= 18, `${spec.id} roof geometry should have valid triangles`);
      assert.ok(compiled.trimGeometry && compiled.trimGeometry.getAttribute("position").count >= 36, `${spec.id} must include structural trim/plinth/frame geometry`);
      assert.ok(compiled.glazingGeometry && compiled.glazingGeometry.getAttribute("position").count >= 36, `${spec.id} must include glazing/window geometry`);
      assert.ok(compiled.accentGeometry && compiled.accentGeometry.getAttribute("position").count >= 18, `${spec.id} must include architectural accents (shutters/doors/lit panes/ridges)`);
      assert.ok(compiled.wallGeometry.getAttribute("uv"), `${spec.id} must retain UVs for textured LODs`);
      assert.ok(compiled.roofGeometry.getAttribute("uv"), `${spec.id} roof must retain UVs`);
      compiled.wallGeometry.dispose();
      compiled.roofGeometry.dispose();
      compiled.trimGeometry.dispose();
      compiled.glazingGeometry.dispose();
      compiled.accentGeometry.dispose();
    }
  }
});

test("Industrial Block Golden Reference V1.0 remains completely untouched by horizon archetype kit", () => {
  assert.equal(sharedHorizonArchetypeRegistry.listForEnvironment("industrial").length, 0);
  const summary = summarizeWorldHorizon("industrial");
  assert.equal(summary.distantBuildingCount, 0);
  assert.equal(summary.archetypeCount, 0);
  assert.equal(summary.usesSphereBlobs, false);
});

test("WorldHorizonKit summary confirms dense multi-archetype placement across all 4 upgraded environments", () => {
  for (const env of ["homestead", "village", "civic", "metro"] as const) {
    const summary = summarizeWorldHorizon(env);
    assert.equal(summary.usesSphereBlobs, false);
    assert.ok(summary.distantBuildingCount >= 18, `${env} should place rich surrounding buildings (found ${summary.distantBuildingCount})`);
    assert.ok(summary.archetypeCount >= 5, `${env} should instantiate >= 5 unique archetypes (found ${summary.archetypeCount})`);
    assert.ok(summary.footprints.length >= 5, `${env} should expose varied footprints`);
  }
});

test("HorizonArchetypeRegistry supports environment art overrides and ModularAssetRegistry GLB hooks", () => {
  const registry = new HorizonArchetypeRegistry();
  const modular = new ModularAssetRegistry();

  registry.register({
    id: "custom-village-gatehouse",
    label: "Custom Village Gatehouse",
    environments: ["village"],
    footprint: "u-shape",
    roofProfile: "gabled",
    lodRetention: {
      preservesSilhouetteAtFarLod: true,
      preservesRoofProfile: true,
      preservesFacadeTexture: true,
    },
    parts: [
      { kind: "box", role: "wall", offset: [-0.3, 0.4, 0], size: [0.3, 0.8, 0.6] },
      { kind: "box", role: "wall", offset: [0.3, 0.4, 0], size: [0.3, 0.8, 0.6] },
      { kind: "box", role: "wall", offset: [0, 0.75, 0], size: [0.9, 0.25, 0.5] },
      { kind: "gable", role: "roof", offset: [0, 1.05, 0], size: [1.05, 0.34, 0.68] },
    ],
  });

  const villageSpecs = registry.listForEnvironment("village");
  assert.ok(villageSpecs.some((s) => s.id === "custom-village-gatehouse"));

  const firstModularId = modular.list()[0]?.id ?? "missing";
  const bind = registry.bindModularAsset("custom-village-gatehouse", firstModularId, modular);
  assert.equal(bind.bound, true);
  assert.equal(bind.hasRegisteredModularAsset, true);
  assert.equal(registry.get("custom-village-gatehouse")?.modularAssetId, firstModularId);
});

test("every rooftop and upper part across all 24 horizon archetypes is grounded with zero floating gaps", () => {
  for (const spec of DEFAULT_HORIZON_ARCHETYPES) {
    // Compute vertical bounds [minY, maxY] and XZ footprint for each part in unit archetype space
    const bounds = spec.parts.map((p) => {
      const halfY = p.kind === "dome" ? p.size[1] * 0.25 : p.size[1] * 0.5;
      const yaw = p.yaw ?? 0;
      const cos = Math.abs(Math.cos(yaw));
      const sin = Math.abs(Math.sin(yaw));
      const halfX = (p.size[0] * cos + p.size[2] * sin) * 0.5;
      const halfZ = (p.size[0] * sin + p.size[2] * cos) * 0.5;
      return {
        part: p,
        minY: p.offset[1] - halfY,
        maxY: p.offset[1] + halfY,
        minX: p.offset[0] - halfX,
        maxX: p.offset[0] + halfX,
        minZ: p.offset[2] - halfZ,
        maxZ: p.offset[2] + halfZ,
      };
    });

    for (let i = 0; i < bounds.length; i++) {
      const b = bounds[i];
      // Ground-resting parts or facade-mounted glazing/trim are anchored on walls/ground;
      // check every elevated part above Y=0.05 contacts or overlaps at least one other part in 3D
      if (b.minY <= 0.05) continue;
      const hasContact = bounds.some((other, j) => {
        if (i === j) return false;
        const eps = 0.025;
        const overlapX = b.minX <= other.maxX + eps && b.maxX >= other.minX - eps;
        const overlapZ = b.minZ <= other.maxZ + eps && b.maxZ >= other.minZ - eps;
        const overlapY = b.minY <= other.maxY + eps && b.maxY >= other.minY - eps;
        // Require the supporting/attaching part to reach at least as low as b.minY (or overlap vertically)
        return overlapX && overlapZ && overlapY && other.minY < b.minY + 0.02;
      });
      assert.ok(
        hasContact,
        `${spec.id} part #${i} (${b.part.kind}/${b.part.role} at y=${b.part.offset[1].toFixed(2)}, minY=${b.minY.toFixed(2)}) appears to float without structural contact`,
      );
    }
  }
});

test("WorldHorizonKit ground patches never overlap and natural patches stay inside flat valley bounds", () => {
  for (const env of ["homestead", "village", "civic", "metro"] as const) {
    const stats = inspectHorizonGroundPatches(env);
    assert.ok(stats.count > 0, `${env} should place ground patches`);
    assert.equal(stats.overlappingPairs, 0, `${env} ground patches must not overlap (found ${stats.overlappingPairs})`);
    if (env === "homestead" || env === "village") {
      assert.ok(
        stats.maxOuterCornerRadius <= 50,
        `${env} natural ground patches must stay inside flat valley basin (< 50m, got ${stats.maxOuterCornerRadius.toFixed(1)}m)`,
      );
    }
  }
});

test("all 4 upgraded environments extend primary roads off-screen (>= 320m) and Machiya stalls sit clear of the road junction", () => {
  const byId = new Map(scenePresets.map((s) => [s.id, s]));

  for (const envId of ["homestead", "village", "civic", "metro"] as const) {
    const preset = byId.get(envId);
    assert.ok(preset, `missing preset ${envId}`);
    const layout = createEnvironment(preset);
    const roads = layout.surfaces.filter((s) => s.kind === "road" || (s.kind === "path" && Math.max(s.scale[0], s.scale[2]) > 20));
    assert.ok(roads.length > 0, `${envId} should have primary roads/paths`);
    for (const road of roads) {
      const len = Math.max(road.scale[0], road.scale[2]);
      assert.ok(len >= 320, `${envId} road ${road.id} must extend off-screen (>= 320m, got ${len.toFixed(1)}m)`);
    }

    if (envId === "village") {
      const ewRoad = roads.find((r) => r.scale[0] > r.scale[2]);
      const nsRoad = roads.find((r) => r.scale[2] > r.scale[0]);
      assert.ok(ewRoad && nsRoad, "Machiya village must have both E-W and N-S lanes");
      const stalls = layout.props.filter((p) => p.kind === "market");
      assert.equal(stalls.length, 3, "Machiya village should have 3 market stalls");

      const ewMinZ = ewRoad.position[2] - ewRoad.scale[2] * 0.5;
      const ewMaxZ = ewRoad.position[2] + ewRoad.scale[2] * 0.5;
      const nsMinX = nsRoad.position[0] - nsRoad.scale[0] * 0.5;
      const nsMaxX = nsRoad.position[0] + nsRoad.scale[0] * 0.5;

      for (const stall of stalls) {
        const sMinX = stall.position[0] - stall.scale[0] * 0.5;
        const sMaxX = stall.position[0] + stall.scale[0] * 0.5;
        const sMinZ = stall.position[2] - stall.scale[2] * 0.5;
        const sMaxZ = stall.position[2] + stall.scale[2] * 0.5;
        const overlapsEW = sMaxZ > ewMinZ && sMinZ < ewMaxZ;
        const overlapsNS = sMaxX > nsMinX && sMinX < nsMaxX;
        assert.equal(
          overlapsEW,
          false,
          `Machiya stall ${stall.id} (z=${sMinZ.toFixed(2)}..${sMaxZ.toFixed(2)}) overlaps E-W road (${ewMinZ.toFixed(2)}..${ewMaxZ.toFixed(2)})`,
        );
        assert.equal(
          overlapsNS,
          false,
          `Machiya stall ${stall.id} (x=${sMinX.toFixed(2)}..${sMaxX.toFixed(2)}) overlaps N-S road (${nsMinX.toFixed(2)}..${nsMaxX.toFixed(2)})`,
        );
      }
    }
  }
});

test("zero foreground-vs-horizon or horizon-vs-horizon building overlaps across all 4 environments", () => {
  for (const env of ["homestead", "village", "civic", "metro"] as const) {
    const stats = inspectHorizonBuildings(env);
    assert.ok(stats.count >= 18, `${env} should place >= 18 non-overlapping horizon buildings (got ${stats.count})`);
    assert.equal(
      stats.horizonOverlaps,
      0,
      `${env} horizon buildings must never overlap neighbors (found ${stats.horizonOverlaps}, min clearance ${stats.minHorizonClearanceM.toFixed(2)}m)`,
    );
    assert.equal(
      stats.foregroundOverlaps,
      0,
      `${env} horizon buildings must never overlap foreground buildings (found ${stats.foregroundOverlaps}, min clearance ${stats.minForegroundClearanceM.toFixed(2)}m)`,
    );

    if (env === "homestead" || env === "village") {
      const patches = inspectHorizonGroundPatches(env);
      assert.equal(
        patches.buildingPatchOverlaps,
        0,
        `${env} natural ground patches must never clip underneath buildings (found ${patches.buildingPatchOverlaps})`,
      );
    }
  }
});

test("Machiya utility poles form one continuous connectable power line spanning the extended road", () => {
  const villagePreset = scenePresets.find((s) => s.id === "village");
  assert.ok(villagePreset, "missing village preset");
  const layout = createEnvironment(villagePreset);
  const poles = layout.props
    .filter((p) => p.kind === "utility-pole")
    .sort((a, b) => a.position[0] - b.position[0]);
  assert.ok(poles.length >= 12, `expected >= 12 village utility poles (got ${poles.length})`);
  assert.ok(poles[0].position[0] <= -75, `westmost pole should extend deep along road (got ${poles[0].position[0].toFixed(1)}m)`);
  assert.ok(poles[poles.length - 1].position[0] >= 75, `eastmost pole should extend deep along road (got ${poles[poles.length - 1].position[0].toFixed(1)}m)`);
  for (let i = 0; i < poles.length - 1; i++) {
    const span = poles[i + 1].position[0] - poles[i].position[0];
    assert.ok(
      span > 4 && span <= 16,
      `consecutive Machiya poles #${i}->#${i + 1} span ${span.toFixed(2)}m must stay within continuous catenary range (4..16m)`,
    );
  }
});

test("no two window shutters overlap on any horizon archetype facade", () => {
  for (const spec of DEFAULT_HORIZON_ARCHETYPES) {
    // Identify shutter accent parts (thin 0.018m depth, 0.034m width boxes emitted by addWindowRow)
    const shutters = spec.parts.filter(
      (p) =>
        p.role === "accent" &&
        p.kind === "box" &&
        ((Math.abs(p.size[0] - 0.034) < 0.002 && Math.abs(p.size[2] - 0.018) < 0.002) ||
          (Math.abs(p.size[2] - 0.034) < 0.002 && Math.abs(p.size[0] - 0.018) < 0.002)),
    );
    for (let i = 0; i < shutters.length; i++) {
      const a = shutters[i];
      for (let j = i + 1; j < shutters.length; j++) {
        const b = shutters[j];
        const overlapX =
          Math.abs(a.offset[0] - b.offset[0]) < (a.size[0] + b.size[0]) * 0.5 - 0.002;
        const overlapY =
          Math.abs(a.offset[1] - b.offset[1]) < (a.size[1] + b.size[1]) * 0.5 - 0.002;
        const overlapZ =
          Math.abs(a.offset[2] - b.offset[2]) < (a.size[2] + b.size[2]) * 0.5 - 0.002;
        assert.equal(
          overlapX && overlapY && overlapZ,
          false,
          `${spec.id} shutters #${i} and #${j} overlap at (${a.offset.join(",")}) vs (${b.offset.join(",")})`,
        );
      }
    }
  }
});
