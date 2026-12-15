import test from "node:test";
import assert from "node:assert/strict";
import { DebrisPool, MAX_REACTIVATED_BODIES_PER_EVENT } from "./debris";
import type { DebrisDescriptor } from "./types";

function makeDescriptor(id: string, x: number, y: number, z: number): DebrisDescriptor {
  return {
    id,
    partId: "upper-wall",
    material: "brick",
    shape: "chunk",
    size: [0.42, 0.34, 0.38],
    volume: 0.054,
    position: [x, y, z],
    rotation: [0, 0, 0],
    impulse: [0, 0, 0],
    launchVelocity: [0, 0, 0],
  };
}

test("Settled elevated rubble linked to a fractured/removed slab reactivates instead of floating", () => {
  const pool = new DebrisPool("medium", true);
  const elevated = makeDescriptor("chunk-elevated", 1.2, 4.2, 0.5);
  const grounded = makeDescriptor("chunk-ground", 1.2, 0.22, 0.5);

  pool.add([elevated, grounded]);
  pool.settle(elevated.id, [1.2, 4.2, 0.5], [0, 0, 0], {
    partId: "slab-level-2",
    revision: 0,
  });
  pool.settle(grounded.id, [1.2, 0.22, 0.5], [0, 0, 0]);

  assert.equal(pool.snapshot().active.length, 0);
  assert.equal(pool.snapshot().passive.length, 2);

  const reactivated = pool.invalidateSupport(
    "slab-level-2",
    { minX: -3, maxX: 3, minY: 3.6, maxY: 4.0, minZ: -3, maxZ: 3 },
    1,
  );
  assert.equal(reactivated, 1, "Only elevated rubble supported by the invalidated slab should wake");

  const snap = pool.snapshot();
  assert.equal(snap.active.length, 1);
  assert.equal(snap.active[0].id, elevated.id);
  assert.equal(snap.passive.length, 1);
  assert.equal(snap.passive[0].id, grounded.id, "Ground-level settled rubble must stay undisturbed");
});

test("Elevated settled rubble inside an invalidated support AABB wakes even without explicit partId link", () => {
  const pool = new DebrisPool("high", true);
  const d = makeDescriptor("chunk-unlinked", 0.5, 5.1, -0.4);
  pool.add([d]);
  pool.settle(d.id, [0.5, 5.1, -0.4], [0, 0, 0]);

  const woken = pool.invalidateRegion({
    minX: -2,
    maxX: 2,
    minY: 4.4,
    maxY: 4.9,
    minZ: -2,
    maxZ: 2,
  });
  assert.equal(woken, 1);
  assert.equal(pool.snapshot().active.some((item) => item.id === d.id), true);
});

test("Bulk support invalidation respects active body cap and moves overflow into gravity flight", () => {
  const pool = new DebrisPool("low", true); // activeBodies cap = 14, per-event cap = 12
  const count = MAX_REACTIVATED_BODIES_PER_EVENT + 8;
  const descriptors = Array.from({ length: count }, (_, i) =>
    makeDescriptor(`bulk-${i}`, -2 + (i % 5) * 0.8, 4.3, -1 + Math.floor(i / 5) * 0.6),
  );

  for (const desc of descriptors) {
    pool.add([desc]);
    pool.settle(desc.id, desc.position, [0, 0, 0], {
      partId: "roof-main",
      revision: 0,
    });
  }

  const woken = pool.invalidateSupport(
    "roof-main",
    { minX: -4, maxX: 4, minY: 3.8, maxY: 4.1, minZ: -4, maxZ: 4 },
    1,
  );
  assert.equal(woken, count);

  const snap = pool.snapshot();
  assert.ok(
    snap.active.length <= MAX_REACTIVATED_BODIES_PER_EVENT,
    `Active dynamic reactivations (${snap.active.length}) must stay bounded by ${MAX_REACTIVATED_BODIES_PER_EVENT}`,
  );
  const flyingPassive = snap.passive.filter((d) => Boolean(d.visualFlight));
  assert.equal(
    flyingPassive.length,
    count - snap.active.length,
    "All overflow invalidated rubble must transition into smooth gravity-driven visualFlight",
  );
});
