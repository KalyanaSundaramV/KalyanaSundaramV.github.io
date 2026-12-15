import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCHITECTURAL_TEXTURE_KEYS,
  ARCHITECTURAL_TEXTURE_SPECS,
  architecturalTexture,
} from "./architecturalTextures";
import { METRO_ART } from "../environments/metro/config";
import { metroBuildingBoxes, metroTowerArchetype } from "../environments/metro/district";
import { createEnvironment, scenePresets } from "../../../lib/destruction";

test("Shared architectural texture library defines valid power-of-2 texture specs for all environments", () => {
  assert.ok(ARCHITECTURAL_TEXTURE_KEYS.length >= 10);
  for (const key of ARCHITECTURAL_TEXTURE_KEYS) {
    const spec = ARCHITECTURAL_TEXTURE_SPECS[key];
    assert.ok(spec, `Missing texture spec for ${key}`);
    assert.ok(spec.size === 256 || spec.size === 512, `${key} texture size must be power-of-2`);
    assert.ok(spec.repeat[0] > 0 && spec.repeat[1] > 0, `${key} repeat must be positive`);
    assert.ok(spec.description.length > 10);
    // In Node runtime without DOM canvas, gracefully returns null without throwing
    assert.equal(architecturalTexture(key), null);
  }
});

test("Metro Core LOD threshold stays beyond overview framing and uses hysteresis", () => {
  const metro = scenePresets.find((s) => s.id === "metro")!;
  const env = createEnvironment(metro);
  assert.ok(
    METRO_ART.lodDistance > env.overviewDistance,
    `Metro lodDistance (${METRO_ART.lodDistance}m) must exceed overviewDistance (${env.overviewDistance}m) to prevent mid-zoom detail drop`,
  );
  assert.ok(
    METRO_ART.lodHysteresis >= 0.12 && METRO_ART.lodHysteresis <= 0.35,
    `Metro lodHysteresis (${METRO_ART.lodHysteresis}) must be smoothly configured`,
  );
});

test("Metro Core far LOD preserves textured facade shells and distinct crown silhouettes across all 4 archetypes", () => {
  const metro = scenePresets.find((s) => s.id === "metro")!;
  const env = createEnvironment(metro);
  const buildings = env.props.filter((p) => p.kind === "building");
  assert.ok(buildings.length >= 8);

  const seenArchetypes = new Set<string>();
  for (const b of buildings) {
    seenArchetypes.add(metroTowerArchetype(b.id));
    const far = metroBuildingBoxes(b, true);
    const facadeFaces = far.filter((box) => box.role === "facade");
    assert.ok(
      facadeFaces.length >= 4,
      `Metro far LOD for ${b.id} must use textured facade shells on all 4 elevations (found ${facadeFaces.length})`,
    );
    const crownParts = far.filter((box) => box.position[1] > b.scale[1] + 0.25);
    assert.ok(
      crownParts.length >= 2,
      `Metro far LOD for ${b.id} must preserve its distinctive roofline/crown silhouette`,
    );
  }
  assert.ok(seenArchetypes.size >= 3, `Expected multiple Metro archetypes, got ${seenArchetypes.size}`);
});
