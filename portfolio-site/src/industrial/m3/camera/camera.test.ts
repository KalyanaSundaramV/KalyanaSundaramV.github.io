import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { sceneZoomLimits, CameraMotionPipeline, sanitizePose, type CameraMotionConstraints } from "./pipeline";
import { CameraDirector } from "./director";
import { clampFocus, resolveObstructions } from "./math";
import { CAMERA_PRESETS, DEFAULT_CAMERA_ZOOM_LIMITS } from "./presets";
import { cameraSceneFromExistingWorld } from "./integration";
import { createBuilding, createEnvironment, scenePresets } from "../../../lib/destruction";
import type { CameraBounds, CameraObstacle } from "./types";

test("sceneZoomLimits permits zooming out to full configured max distance without arbitrary building ceiling", () => {
  const bounds: CameraBounds = {
    min: [-6, 0, -5],
    max: [6, 12, 5],
  };
  const aspect = 16 / 9;
  const requested = { minDistance: 17, maxDistance: 55, minOrthoZoom: 0.76, maxOrthoZoom: 2.4 };
  const limits = sceneZoomLimits(bounds, aspect, requested);

  assert.equal(limits.maxDistance >= 55, true, `maxDistance (${limits.maxDistance}) must be at least 55m`);
  assert.equal(limits.minDistance >= 2.5, true, `minDistance (${limits.minDistance}) must prevent clipping inside geometry`);
  assert.equal(limits.minDistance <= 17, true, `minDistance (${limits.minDistance}) must respect requested minimum`);
});

test("CameraMotionPipeline preserves user intent and applies cinematic framing as non-destructive offset", () => {
  const initial = {
    target: new Vector3(0, 5, 0),
    azimuth: 0.35,
    polar: 1.2,
    distance: 38,
    zoom: 1.1,
  };
  const motion = new CameraMotionPipeline(initial);
  const bounds: CameraBounds = { min: [-15, 0, -15], max: [15, 20, 15] };
  const constraints: CameraMotionConstraints = {
    bounds,
    obstacles: [],
    limits: { minDistance: 10, maxDistance: 60, minOrthoZoom: 0.5, maxOrthoZoom: 2.5 },
    minPolar: 0.16,
    maxPolar: 1.5,
  };

  // User intent starts at initial target
  assert.deepEqual(motion.getIntent().target, initial.target);

  // Apply a temporary cinematic framing offset towards an impact point at x=4, y=6, z=2
  const cinematicOffset = new Vector3(3, 1, 2);
  const frame1 = motion.advance(0.1, constraints, cinematicOffset);

  // Intent target remains strictly untouched
  assert.equal(motion.getIntent().target.x, 0);
  assert.equal(motion.getIntent().target.y, 5);
  assert.equal(motion.getIntent().target.z, 0);
  // Displayed target smoothly shifts towards the offset
  assert.equal(frame1.pose.target.x > 0, true, "Displayed target must shift towards offset");

  // When cinematic offset is cleared, displayed target glides back to user intent
  for (let i = 0; i < 20; i++) {
    motion.advance(0.1, constraints, null);
  }
  const frameRestored = motion.advance(0.1, constraints, null);
  assert.equal(Math.abs(frameRestored.pose.target.x - initial.target.x) < 0.05, true);
  assert.equal(Math.abs(frameRestored.pose.target.y - initial.target.y) < 0.05, true);
});

test("CameraDirector generates bounded, decaying destruction offsets and interrupts immediately on manual input", () => {
  const director = new CameraDirector();
  director.setPreset("hero");

  const baseTarget = new Vector3(0, 4, 0);
  const now = 1000;

  // Emit a tool impact event at x=8, y=5, z=4
  director.event({ type: "impact", point: [8, 5, 4], magnitude: 0.8 }, now);
  assert.equal(director.following, true);

  const offset1 = director.updateOffset(baseTarget, now + 100, 0.05);
  assert.equal(offset1.length() > 0, true, "Offset must be non-zero after impact");
  assert.equal(offset1.length() <= 5.5, true, "Offset must be bounded within 5.5m max displacement");

  // User moves or interacts -> interrupt()
  director.interrupt();
  assert.equal(director.following, false);

  // Offset immediately clears/decays to zero
  for (let i = 0; i < 15; i++) {
    director.updateOffset(baseTarget, now + 200 + i * 50, 0.05);
  }
  const clearedOffset = director.updateOffset(baseTarget, now + 1000, 0.05);
  assert.equal(clearedOffset.lengthSq() < 1e-4, true, "Offset must decay to zero after interrupt");
});

test("CameraDirector handles collapse-start and major-fragment-fall events without excessive shake", () => {
  const director = new CameraDirector();
  const now = 2000;

  director.event({ type: "collapse-start", point: [0, 8, 2], magnitude: 0.9 }, now);
  assert.equal(director.following, true);

  const [sx, sy] = director.shake(0.016, 0.65, false);
  assert.equal(Math.hypot(sx, sy) <= 0.25, true, `Shake amplitude (${Math.hypot(sx, sy)}) must be bounded`);

  director.event({ type: "collapse-complete", point: [0, 2, 0] }, now + 2500);
  assert.equal(director.following, false);
});

test("resolveObstructions lifts elevation over neighbouring prop roofs instead of violently halving distance", () => {
  const focus = new Vector3(0, 3, 0);
  // Camera wants to be at x=0, y=4, z=30 (distance = 30.01m)
  const proposed = new Vector3(0, 4, 30);
  // Neighbouring prop building between focus and camera: z=[8, 16], y=[-0.5, 6], x=[-5, 5]
  const propObstacle: CameraObstacle = {
    bounds: {
      min: [-5, -0.5, 8],
      max: [5, 6, 16],
    },
    blocksView: true,
  };

  const cleared = resolveObstructions(focus, proposed, [propObstacle], 1.65);

  // Distance along ground/radial should be preserved (no violent halving to 7m)
  const dist = cleared.distanceTo(focus);
  assert.equal(dist >= 28, true, `Cleared distance (${dist}m) must be preserved near proposed 30m`);
  // Camera height should be elevated above obstacle roof (roof max.y = 6.0)
  assert.equal(cleared.y >= 6.0, true, `Camera elevation (${cleared.y}m) must clear obstacle roof (6.0m)`);
});

test("clampFocus allows generous panning within parcel and prevents flying into void", () => {
  const bounds: CameraBounds = { min: [-10, 0, -10], max: [10, 15, 10] };

  // Modest pan outside hero footprint (e.g. x=18) is permitted within parcel padding
  const p1 = clampFocus(new Vector3(18, 5, 0), bounds);
  assert.equal(p1.x, 18, "Pan within parcel padding must be allowed");

  // Extreme pan into the void is clamped safely
  const p2 = clampFocus(new Vector3(65, 5, 0), bounds);
  assert.equal(p2.x <= 26, true, "Extreme pan into void must be clamped");
});

test("cameraSceneFromExistingWorld produces valid bounds and focus across all five environment presets", () => {
  const presetIds = ["industrial", "homestead", "village", "civic", "metro"] as const;

  for (const id of presetIds) {
    const scene = scenePresets.find((s) => s.id === id);
    assert.equal(Boolean(scene), true, `Scene preset ${id} must exist`);
    if (!scene) continue;

    const parts = createBuilding(scene);
    const env = createEnvironment(scene);
    const config = cameraSceneFromExistingWorld(scene, parts, env.props);
    assert.equal(config.sceneFocus.every(Number.isFinite), true, `${id} sceneFocus must be finite numbers`);
    assert.equal(config.targetBounds.min.every(Number.isFinite), true, `${id} targetBounds.min must be finite numbers`);
    assert.equal(config.targetBounds.max.every(Number.isFinite), true, `${id} targetBounds.max must be finite numbers`);
    assert.equal(config.targetBounds.max[1] > config.targetBounds.min[1], true, `${id} height must be positive`);
    assert.equal(Array.isArray(config.obstacles), true, `${id} obstacles must be an array`);
  }
});

test("CAMERA_PRESETS preserve user distance and framing specs across all view modes", () => {
  const ids = Object.keys(CAMERA_PRESETS) as Array<keyof typeof CAMERA_PRESETS>;
  assert.equal(ids.length >= 6, true, "Must have at least 6 camera presets");

  for (const id of ids) {
    const p = CAMERA_PRESETS[id];
    assert.equal(Number.isFinite(p.distance), true, `${id} distance must be finite`);
    assert.equal(p.distance >= 25 && p.distance <= 50, true, `${id} distance (${p.distance}) must be within sensible range`);
    assert.equal(Number.isFinite(p.orthoZoom), true, `${id} orthoZoom must be finite`);
    assert.equal(p.polar > 0 && p.polar < Math.PI, true, `${id} polar must be within hemisphere`);
  }
});
