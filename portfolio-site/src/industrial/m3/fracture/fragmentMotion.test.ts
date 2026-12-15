import test from "node:test";
import assert from "node:assert/strict";
import { fragmentFlightPose, fragmentsOverlap, toolFragmentVelocity } from "./fragmentMotion";
import type { DebrisDescriptor } from "./types";

test("gravity and plasma release without artificial impulse", () => {
  assert.deepEqual(toolFragmentVelocity([1, 1, 1], .1, "brick", "gravity"), [0, 0, 0]);
  assert.deepEqual(toolFragmentVelocity([1, 1, 1], .1, "steel", "impact", "plasma"), [0, 0, 0]);
});

test("hammer and crusher chips do not behave like explosions", () => {
  const direction: [number, number, number] = [1, 1, 0];
  const hammer = toolFragmentVelocity(direction, .1, "brick", "impact", "hammer");
  const crusher = toolFragmentVelocity(direction, .1, "brick", "impact", "crusher");
  const blast = toolFragmentVelocity(direction, .1, "brick", "blast", "dynamite");
  assert.ok(Math.hypot(...crusher) < Math.hypot(...hammer));
  assert.ok(Math.hypot(...hammer) < Math.hypot(...blast));
  assert.ok(Math.hypot(...blast) <= 2.7);
  assert.ok(hammer[1] < hammer[0]);
});

test("large and dense fragments move less than small light fragments", () => {
  const small = toolFragmentVelocity([1, 0, 0], .15, "wood", "blast", "dynamite");
  const large = toolFragmentVelocity([1, 0, 0], 2, "concrete", "blast", "dynamite");
  assert.ok(Math.hypot(...large) < Math.hypot(...small));
  assert.deepEqual(toolFragmentVelocity([NaN, 0, 0], 1, "brick", "blast"), [0, 0, 0]);
});

test("staged gravity flight preserves position and velocity", () => {
  const start: [number, number, number] = [0, 5, 0];
  const size: [number, number, number] = [.2, .2, .2];
  const velocity: [number, number, number] = [1, 0, 0];
  const pose = fragmentFlightPose(start, size, velocity, .1);
  assert.equal(pose.position[0], .1);
  assert.ok(Math.abs(pose.position[1] - 4.94) < 1e-10);
  assert.ok(Math.abs(pose.velocity[1] + 1.2) < 1e-10);
  assert.equal(pose.landed, false);
  const landed = fragmentFlightPose(start, size, velocity, 20);
  assert.equal(landed.landed, true);
  assert.deepEqual(landed.velocity, [0, 0, 0]);
});

function descriptor(id: string, x: number): DebrisDescriptor {
  return { id, partId: "wall", material: "brick", shape: "wedge",
    position: [x, 5, 0], rotation: [0, 0, 0], size: [.25, .25, .25],
    impulse: [0, 0, 0], launchVelocity: [0, 0, 0], volume: .1, spawnRadius: .2 };
}

test("conservative sibling hull spacing rejects overlap but not separated pieces", () => {
  assert.equal(fragmentsOverlap(descriptor("a", 0), descriptor("b", .1)), true);
  assert.equal(fragmentsOverlap(descriptor("a", 0), descriptor("b", .5)), false);
});
