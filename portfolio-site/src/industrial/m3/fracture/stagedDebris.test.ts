import test from "node:test";
import assert from "node:assert/strict";
import { DebrisPool } from "./debris";
import type { DebrisDescriptor } from "./types";
import { MAX_ADMISSIONS_PER_FRAME } from "./fragmentMotion";

function piece(id: string, x: number): DebrisDescriptor {
  return { id, partId: "wall", material: "brick", shape: "wedge",
    position: [x, 5, 0], rotation: [0, 0, 0], size: [.25, .25, .25],
    impulse: [0, 0, 0], launchVelocity: [0, 0, 0], spawnRadius: .15,
    volume: .1, releaseOriginY: 5 };
}

test("admissions are bounded, all pending chips remain visible", () => {
  const pool = new DebrisPool("high", true);
  pool.add(Array.from({length: 18}, (_, i) => piece(String(i), i)));
  assert.equal(pool.activeBodyCount, 0);
  assert.equal(pool.pendingBodyCount, 18);
  assert.equal(pool.snapshot().passive.length, 18);
  pool.tick(1/60, () => true);
  assert.equal(pool.activeBodyCount, MAX_ADMISSIONS_PER_FRAME);
  assert.equal(pool.snapshot().active.length + pool.snapshot().passive.length, 18);
  assert.ok(pool.snapshot().active.every(d => d.position[1] < 5 && d.launchVelocity![1] < 0));
  pool.tick(1/60, () => true);
  pool.tick(1/60, () => true);
  assert.equal(pool.pendingBodyCount, 0);
  assert.equal(pool.activeBodyCount, 18);
});

test("paused simulation cannot admit queued bodies", () => {
  const pool = new DebrisPool("high", true);
  pool.add([piece("a", 0)]);
  pool.tick(0, () => true);
  assert.equal(pool.activeBodyCount, 0);
  assert.equal(pool.pendingBodyCount, 1);
});

test("blocked physical admission keeps visible flight, releases reserved slot", () => {
  const pool = new DebrisPool("low", true);
  pool.add([piece("a", 0)]);
  for (let i = 0; i < 30; i++) pool.tick(1/60, () => false);
  assert.equal(pool.activeBodyCount, 0);
  assert.equal(pool.pendingBodyCount, 0);
  assert.equal(pool.admissionFallbackCount, 1);
  assert.equal(pool.snapshot().passive.length, 1);
  assert.ok(pool.snapshot().passive[0].visualFlight);
  pool.clear();
  assert.equal(pool.visibleInstanceCount, 0);
  assert.equal(pool.admissionFallbackCount, 0);
});

test("same-tick overlapping hulls cannot both be admitted", () => {
  const pool = new DebrisPool("low", true);
  pool.add([piece("a", 0), piece("b", .01)]);
  pool.tick(1/60, () => true);
  assert.equal(pool.activeBodyCount, 1);
  assert.equal(pool.pendingBodyCount, 1);
});

test("legacy descriptors retain immediate admission and budget semantics", () => {
  const pool = new DebrisPool("low", true);
  const d = piece("old", 0);
  delete d.spawnRadius;
  pool.add([d]);
  assert.equal(pool.activeBodyCount, 1);
  assert.equal(pool.pendingBodyCount, 0);
});
