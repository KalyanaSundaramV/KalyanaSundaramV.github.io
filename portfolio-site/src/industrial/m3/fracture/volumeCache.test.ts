import test from "node:test";
import assert from "node:assert/strict";
import { createPartGrid, cellRemovedVolume } from "./grid";
import { getChipProfile, createScar } from "./chips";
import type { FracturePart, FractureCell } from "./types";

const part: FracturePart = {
  id: "volume-cache-test", kind: "wall", shape: "box", position: [0, 2, 0],
  scale: [2, 2, 0.3], rotation: [0, 0, 0], material: "brick", color: "#ab5537",
};
function exact(cell: FractureCell) {
  if (cell.stage === "removed") return cell.fullVolume;
  const profile = getChipProfile(cell);
  return profile ? Math.min(cell.fullVolume, profile.area * profile.depth) : 0;
}
test("cached removal volume agrees with direct geometry through damage, scar edits and reset", () => {
  const state = createPartGrid(part, { cellSize: 0.48, maxCellsPerPart: 384, maxDebrisPerImpact: 18, budget: "high", seed: 37 });
  const cell = state.cells[0];
  cell.scar = createScar(cell, cell.center, [1, 0], "brick", 7);
  cell.stage = "cratered";
  for (const damage of [0.2, 0.44, 0.7, 0.83, 0.98]) {
    cell.damage = damage;
    assert.equal(cellRemovedVolume(cell), exact(cell));
    assert.equal(cellRemovedVolume(cell), exact(cell));
  }
  cell.scar.center[0] += 0.001;
  assert.equal(cellRemovedVolume(cell), exact(cell));
  cell.polygon[1][0] += 0.001;
  assert.equal(cellRemovedVolume(cell), exact(cell));
  cell.stage = "removed";
  assert.equal(cellRemovedVolume(cell), cell.fullVolume);
  cell.stage = "intact";
  cell.damage = 0;
  cell.scar = undefined;
  assert.equal(cellRemovedVolume(cell), 0);
});
