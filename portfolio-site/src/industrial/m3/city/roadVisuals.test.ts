import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "three";
import {
  clipRoadSegmentsAtIntersections,
  computeRoadDashOffsets,
} from "@/components/lab/industrialTextures";
import { createBuilding, createEnvironment, scenePresets } from "@/lib/destruction";
import { buildCityMeshes, buildJunctionCornerFillets } from "./geometry";
import { createDistrictSurfaceMaterials } from "./districtSurface";
import { M3_ROAD_GRAPH } from "./roadGraph";
import { M3_PARCELS, HERO_CLEARANCE } from "./parcels";
import { createStreetFixtures } from "./cityLayout";
import { createDistrictDecor } from "./districtDetails";
import {
  artClearanceIssues,
  centeredPavers,
  crossingPavers,
  machiyaGroutAndGutters,
} from "@/industrial/m31/machiya/geometry";
import type { MachiyaQuality } from "@/industrial/m31/machiya/config";
import { RURAL, type RuralQuality } from "../environments/rural/config";
import { planRuralArt, ruralArtIssues } from "../environments/rural/geometry";

test("Industrial district meshes and dedicated curb/markings/gutter/iron materials remain valid", () => {
  const meshes = buildCityMeshes(M3_ROAD_GRAPH);
  for (const key of [
    "asphalt",
    "shoulders",
    "sidewalks",
    "curbs",
    "markings",
    "ground",
    "gravel",
    "gutters",
    "iron",
  ] as const) {
    const geom = meshes[key];
    const pos = geom.getAttribute("position");
    const col = geom.getAttribute("color");
    const uv = geom.getAttribute("uv");
    assert.ok(pos && pos.count > 0, `${key} has positions`);
    assert.ok(col && col.count === pos.count, `${key} has vertex colors`);
    assert.ok(uv && uv.count === pos.count, `${key} has UVs`);
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)), `${key} vertex ${i} is finite`);
    }
  }

  const curbUv = meshes.curbs.getAttribute("uv");
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < curbUv.count; i++) {
    const v = curbUv.getY(i);
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  assert.ok(maxV - minV > 0.5, "curb vertical UVs span a non-degenerate range");

  const materials = createDistrictSurfaceMaterials();
  assert.equal(materials.markings.polygonOffset, true);
  assert.equal(materials.iron.polygonOffset, true);
  assert.ok(materials.curb.roughness < materials.asphalt.roughness);
  assert.ok(materials.iron.metalness > 0.4);
});

test("Industrial junction radial curb fillets generate smooth corner arcs and quads", () => {
  const fillets = buildJunctionCornerFillets(M3_ROAD_GRAPH);
  assert.ok(fillets.length >= 20, `Generated ${fillets.length} corner fillets across junctions`);

  for (const fillet of fillets) {
    assert.equal(fillet.arc.length, 7, "Each fillet arc has 7 vertices (6 segments)");
    assert.equal(fillet.curbFaceQuads.length, 6, "Each fillet has 6 curb face quads");
    assert.equal(fillet.curbCapQuads.length, 6, "Each fillet has 6 curb cap quads");
    assert.equal(fillet.gutterQuads.length, 6, "Each fillet has 6 gutter quads");
    assert.ok(fillet.asphaltWedge.length >= 3, "Each fillet has an asphalt union wedge polygon");

    for (const pt of fillet.arc) {
      assert.ok(Number.isFinite(pt[0]) && Number.isFinite(pt[1]), "Fillet arc coordinates are finite");
    }
  }
});

test("Industrial street furniture (hydrants, signs, utility poles, bollards, barriers) generate and clear hero clearance", () => {
  const fixtures = createStreetFixtures(M3_ROAD_GRAPH, M3_PARCELS);
  const kinds = new Set(fixtures.map(f => f.kind));
  assert.ok(kinds.has("hydrant"), "fixtures include hydrants");
  assert.ok(kinds.has("sign"), "fixtures include signs");
  assert.ok(kinds.has("utilityPole"), "fixtures include utility poles");
  assert.ok(kinds.has("bollard"), "fixtures include bollards");
  assert.ok(kinds.has("barrier"), "fixtures include canal barriers");

  for (const f of fixtures) {
    const { x, z } = f;
    const insideHero =
      x >= HERO_CLEARANCE.minX - 0.5 &&
      x <= HERO_CLEARANCE.maxX + 0.5 &&
      z >= HERO_CLEARANCE.minZ - 0.5 &&
      z <= HERO_CLEARANCE.maxZ + 0.5;
    assert.equal(
      insideHero,
      false,
      `fixture ${f.kind} at (${x}, ${z}) is outside hero bounds`,
    );
  }

  const decor = createDistrictDecor(M3_PARCELS, M3_ROAD_GRAPH);
  assert.ok(decor.hydrants.length > 0, "decor has hydrants");
  assert.ok(decor.signs.length > 0, "decor has signs");
  assert.ok(decor.bollards.length > 0, "decor has bollards");
  assert.ok(decor.utilityPoles.length > 0, "decor has utility poles");
  assert.ok(decor.barriers.length > 0, "decor has barriers");
});

test("Legacy Surface curb clipping and dash filtering eliminate Civic and Metro intersection overlaps", () => {
  for (const sceneId of ["civic", "metro"] as const) {
    const preset = scenePresets.find((s) => s.id === sceneId)!;
    const env = createEnvironment(preset);
    const roads = env.surfaces.filter((s) => s.kind === "road");
    assert.ok(roads.length >= 2, `${sceneId} has intersecting roads`);

    for (const road of roads) {
      const horiz = road.scale[0] >= road.scale[2];
      const otherRoads = roads.filter(
        (other) =>
          other.id !== road.id && (other.scale[0] >= other.scale[2]) !== horiz,
      );

      for (const side of [-1, 1] as const) {
        const segs = clipRoadSegmentsAtIntersections(road, side, env.surfaces);
        const roadWidth = horiz ? road.scale[2] : road.scale[0];
        const centerAlong = horiz ? road.position[0] : road.position[2];
        const curbPerp =
          (horiz ? road.position[2] : road.position[0]) +
          side * (roadWidth / 2 + 0.12);

        for (const seg of segs) {
          assert.ok(seg.end > seg.start);
          const worldStart = centerAlong + seg.start;
          const worldEnd = centerAlong + seg.end;
          for (const other of otherRoads) {
            const otherCrossCenter = horiz ? other.position[2] : other.position[0];
            const otherCrossHalfLen = (horiz ? other.scale[2] : other.scale[0]) / 2;
            if (
              curbPerp < otherCrossCenter - otherCrossHalfLen ||
              curbPerp > otherCrossCenter + otherCrossHalfLen
            ) {
              continue;
            }
            const otherAlongCenter = horiz ? other.position[0] : other.position[2];
            const otherAlongHalfW = (horiz ? other.scale[0] : other.scale[2]) / 2;
            const overlaps =
              worldEnd > otherAlongCenter - otherAlongHalfW + 0.01 &&
              worldStart < otherAlongCenter + otherAlongHalfW - 0.01;
            assert.equal(
              overlaps,
              false,
              `${sceneId} curb segment [${worldStart}, ${worldEnd}] overlaps ${other.id}`,
            );
          }
        }
      }

      const dashes = computeRoadDashOffsets(road, env.surfaces);
      assert.ok(dashes.length > 0, `${sceneId} road ${road.id} keeps visible dashes`);
    }
  }
});

test("Machiya pavers, grout, and gutters maintain clearance bounds and stone variation", () => {
  assert.deepEqual(artClearanceIssues(), []);
  for (const quality of ["low", "medium", "high", "ultra"] as MachiyaQuality[]) {
    const pavers = centeredPavers(quality);
    const tones = new Set(pavers.map((p) => p.color));
    assert.ok(tones.size >= 3, `${quality} pavers exhibit stone color variation`);

    const { grout, gutters, wear } = machiyaGroutAndGutters(quality);
    assert.ok(grout.length > 0);
    assert.ok(gutters.length > 0);
    assert.ok(wear.length > 0);

    for (const cp of crossingPavers(quality)) {
      assert.ok(cp.position[1] >= 0.038 && cp.position[1] <= 0.08);
    }
  }
});

test("Rural Track ribbons preserve +Y triangle winding and emit shoulder/rut UVs and color gradients", () => {
  const preset = scenePresets.find((s) => s.id === "homestead")!;
  const layout = createEnvironment(preset);
  const parts = createBuilding(preset);
  const grassBlend = new Color(RURAL.palette.grassBlend);

  for (const quality of ["low", "medium", "high", "ultra"] as RuralQuality[]) {
    const art = planRuralArt(layout, preset.seed, quality, parts);
    assert.deepEqual(ruralArtIssues(art, layout, parts), []);
    assert.ok(art.ribbons.length > 0);

    for (const ribbon of art.ribbons) {
      assert.ok(ribbon.uvs && ribbon.uvs.length === (ribbon.vertices.length / 3) * 2);
      assert.ok(ribbon.colors && ribbon.colors.length === ribbon.vertices.length);
      assert.equal(ribbon.uvs.every(Number.isFinite), true);
      assert.equal(ribbon.colors.every(Number.isFinite), true);

      if (ribbon.kind === "shoulder") {
        // Outer edge vertex (first vertex of first quad) should blend close to grassBlend.
        const r = ribbon.colors[0];
        const g = ribbon.colors[1];
        const b = ribbon.colors[2];
        const distToGrass = Math.hypot(
          r - grassBlend.r,
          g - grassBlend.g,
          b - grassBlend.b,
        );
        assert.ok(distToGrass < 0.08, `shoulder outer edge blends toward grassBlend (${distToGrass})`);
      }
    }
  }
});
