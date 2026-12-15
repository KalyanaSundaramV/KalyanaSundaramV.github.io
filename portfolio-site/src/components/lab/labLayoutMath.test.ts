import test from "node:test";
import assert from "node:assert/strict";
import { computeLabLayoutMetrics } from "./labLayoutMath";

test("desktop embedded container uses popover mode and fits strictly within container bounds", () => {
  const m = computeLabLayoutMetrics({
    width: 1152,
    height: 700,
    topbarBottom: 56,
    dockReserve: 96,
  });
  assert.equal(m.mode, "popover");
  assert.equal(m.compactStop, false);
  assert.equal(m.compactTriggers, false);
  assert.ok(m.panelTop >= 60);
  assert.ok(m.panelTop + m.panelMaxHeight + m.panelBottom <= 700);
  assert.ok(m.panelWidth <= 352);
});

test("mobile portrait embedded container switches to drawer mode and clears topbar, Stop, and dock", () => {
  const m = computeLabLayoutMetrics({
    width: 324,
    height: 560,
    topbarBottom: 46,
    dockReserve: 94,
  });
  assert.equal(m.mode, "drawer");
  assert.equal(m.compactStop, true);
  assert.equal(m.compactTriggers, true);
  assert.equal(m.stopReserve, 44);
  assert.equal(m.panelWidth, 324 - 16);
  assert.ok(m.panelTop >= 52);
  assert.ok(m.panelBottom >= 102);
  assert.equal(m.panelTop + m.panelMaxHeight + m.panelBottom, 560);
});

test("mobile landscape constrained height switches to drawer mode without clipping", () => {
  const m = computeLabLayoutMetrics({
    width: 800,
    height: 360,
    topbarBottom: 46,
    dockReserve: 78,
  });
  assert.equal(m.mode, "drawer");
  assert.equal(m.compactStop, false);
  assert.ok(m.panelMaxHeight >= 150);
  assert.equal(m.panelTop + m.panelMaxHeight + m.panelBottom, 360);
});

test("fullscreen container adapts to full measured dimensions without viewport assumptions", () => {
  const m = computeLabLayoutMetrics({
    width: 1440,
    height: 900,
    topbarBottom: 56,
    dockReserve: 92,
    isFullscreen: true,
  });
  assert.equal(m.mode, "popover");
  assert.ok(m.panelMaxHeight > 700);
  assert.equal(m.panelTop + m.panelMaxHeight + m.panelBottom, 900);
});
