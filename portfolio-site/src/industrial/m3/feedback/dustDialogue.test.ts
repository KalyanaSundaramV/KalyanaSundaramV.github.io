import test from "node:test";
import assert from "node:assert/strict";
import {
  isDustEmittingMaterial,
  toDustFeedbackMaterial,
  dustPaletteForMaterial,
  resolvePedestrianDialogueEvent,
} from "./dustDialogue";

test("Dust material classification covers masonry, plaster, tile, concrete, stone, and wood", () => {
  for (const mat of ["brick", "concrete", "reinforced-concrete", "stone", "plaster", "tile", "wood"]) {
    assert.equal(isDustEmittingMaterial(mat), true, `Expected ${mat} to emit dust`);
    assert.ok(toDustFeedbackMaterial(mat), `Expected non-null feedback material for ${mat}`);
    assert.ok(dustPaletteForMaterial(mat).puffHex.startsWith("#"));
  }
  assert.equal(isDustEmittingMaterial("steel"), false);
  assert.equal(isDustEmittingMaterial("glass"), false);
  assert.equal(toDustFeedbackMaterial("steel"), null);
  assert.equal(toDustFeedbackMaterial("glass"), null);
});

test("Pedestrian dialogue triggers strictly on nearby fresh dust/collapse events and respects cooldown", () => {
  const initial = { serial: 0, until: 0, cooldown: 0 };

  // No dust or collapse event -> must never speak synthetic dust dialogue
  const empty = resolvePedestrianDialogueEvent({
    agentPosition: [4, 0, 4],
    agentSeed: 0.37,
    clock: 10,
    state: initial,
  });
  assert.equal(empty.triggered, false);
  assert.equal(empty.line, null);

  // Out-of-radius dust event -> must stay silent
  const far = resolvePedestrianDialogueEvent({
    agentPosition: [30, 0, 30],
    agentSeed: 0.37,
    clock: 10,
    state: initial,
    dust: { serial: 1, type: "dust", position: [0, 1, 0], radius: 9, severity: 1, at: 9.5 },
  });
  assert.equal(far.triggered, false);

  // Nearby fresh dust event -> triggers contextual dust callout
  const nearDust = resolvePedestrianDialogueEvent({
    agentPosition: [3, 0, 4],
    agentSeed: 0.37,
    clock: 10,
    state: initial,
    dust: { serial: 2, type: "dust", position: [0, 1, 0], radius: 9, severity: 1, at: 9.6 },
  });
  assert.equal(nearDust.triggered, true);
  assert.equal(nearDust.noticeType, "dust");
  assert.ok(nearDust.line && nearDust.line.length > 5);

  // Immediate follow-up inside cooldown window -> suppressed
  const duringCooldown = resolvePedestrianDialogueEvent({
    agentPosition: [3, 0, 4],
    agentSeed: 0.37,
    clock: 12,
    state: nearDust.nextState,
    collapse: { serial: 3, type: "collapse", position: [0, 1, 0], radius: 12, severity: 1.5, at: 11.8 },
  });
  assert.equal(duringCooldown.triggered, false);

  // After cooldown -> collapse takes priority over dust when both are eligible
  const afterCooldown = resolvePedestrianDialogueEvent({
    agentPosition: [3, 0, 4],
    agentSeed: 0.37,
    clock: 17,
    state: nearDust.nextState,
    dust: { serial: 4, type: "dust", position: [0, 1, 0], radius: 12, severity: 1, at: 16.5 },
    collapse: { serial: 5, type: "collapse", position: [0, 1, 0], radius: 12, severity: 1.5, at: 16.8 },
  });
  assert.equal(afterCooldown.triggered, true);
  assert.equal(afterCooldown.noticeType, "collapse");
});
