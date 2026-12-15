import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Matrix4 } from "three";
import {
  resolveFracturePress,
  selectStrikeCandidates,
  tapDragLimit,
} from "./selection";

function makePlaneTriangle(): BufferGeometry {
  const geom = new BufferGeometry();
  geom.setAttribute(
    "position",
    new Float32BufferAttribute(
      [
        -1, -1, 0,
        1, -1, 0,
        0, 1, 0,
      ],
      3,
    ),
  );
  return geom;
}

test("tapDragLimit gives touch taps extra finger-roll tolerance over mouse clicks", () => {
  assert.equal(tapDragLimit("mouse"), 14);
  assert.equal(tapDragLimit("touch"), 26);
});

test("resolveFracturePress accepts slight mouse jitter and touch tap roll, rejecting orbit drags", () => {
  const geom = makePlaneTriangle();
  const matrix = new Matrix4();

  const mouseHit = resolveFracturePress(
    {
      pointerId: 1,
      clientX: 400,
      clientY: 300,
      revision: 0,
      faceIndex: 0,
      point: [0, 0, 0],
      pointerType: "mouse",
    },
    { pointerId: 1, clientX: 409, clientY: 307 }, // ~11.4px jitter
    0,
    1.5,
    geom,
    matrix,
  );
  assert.deepEqual(mouseHit, [0, 0, 0]);

  const mouseOrbitDrag = resolveFracturePress(
    {
      pointerId: 1,
      clientX: 400,
      clientY: 300,
      revision: 0,
      faceIndex: 0,
      point: [0, 0, 0],
      pointerType: "mouse",
    },
    { pointerId: 1, clientX: 425, clientY: 312 }, // >14px drag
    0,
    1.5,
    geom,
    matrix,
  );
  assert.equal(mouseOrbitDrag, null);

  const touchTap = resolveFracturePress(
    {
      pointerId: 7,
      clientX: 200,
      clientY: 400,
      revision: 2,
      faceIndex: 0,
      point: [0.1, 0.1, 0],
      pointerType: "touch",
    },
    { pointerId: 7, clientX: 215, clientY: 412 }, // ~19.2px touch roll
    2,
    1.5,
    geom,
    matrix,
  );
  assert.deepEqual(touchTap, [0.1, 0.1, 0]);
});

test("resolveFracturePress honors allowRevisionAdvance while rejecting depleted parts", () => {
  const geom = makePlaneTriangle();
  const matrix = new Matrix4();
  const press = {
    pointerId: 2,
    clientX: 100,
    clientY: 100,
    revision: 1,
    faceIndex: 0,
    point: [0, 0, 0] as [number, number, number],
    pointerType: "mouse",
  };

  assert.equal(
    resolveFracturePress(press, { pointerId: 2, clientX: 101, clientY: 101 }, 2, 1.0, geom, matrix),
    null,
  );
  assert.deepEqual(
    resolveFracturePress(
      press,
      { pointerId: 2, clientX: 101, clientY: 101 },
      2,
      1.0,
      geom,
      matrix,
      { allowRevisionAdvance: true },
    ),
    [0, 0, 0],
  );
  assert.equal(
    resolveFracturePress(
      press,
      { pointerId: 2, clientX: 101, clientY: 101 },
      2,
      0,
      geom,
      matrix,
      { allowRevisionAdvance: true },
    ),
    null,
  );
});

test("selectStrikeCandidates prevents decorative trims from starving structural parts behind a click", () => {
  const parts = [
    { id: "mullion", kind: "detail", dist: 0 },
    { id: "sill", kind: "detail", dist: 0.04 },
    { id: "lintel", kind: "detail", dist: 0.08 },
    { id: "pane", kind: "window", dist: 0.05 },
    { id: "wall-spandrel", kind: "wall", dist: 0.12 },
    { id: "far-wall", kind: "wall", dist: 3.5 },
  ];

  const selected = selectStrikeCandidates(
    parts,
    "mullion",
    (p) => p.dist,
    1.35,
    2,
  );
  const ids = selected.map((p) => p.id);
  assert.ok(ids.includes("mullion"));
  assert.ok(ids.includes("pane"));
  assert.ok(ids.includes("wall-spandrel"));
  assert.ok(!ids.includes("far-wall"));
});
