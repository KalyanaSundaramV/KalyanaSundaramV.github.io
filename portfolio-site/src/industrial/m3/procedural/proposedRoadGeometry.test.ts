import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { BufferGeometry } from "three";
import { M3_ROAD_GRAPH, type XZ } from "../city/roadGraph";
import { buildProposedIndustrialRoads } from "./proposedRoadGeometry";

function assertValidGeometry(name: string, geom: BufferGeometry) {
  const pos = geom.getAttribute("position");
  const norm = geom.getAttribute("normal");
  const uv = geom.getAttribute("uv");
  const col = geom.getAttribute("color");
  assert.ok(pos && pos.count > 0, `${name}: must have non-empty position attribute`);
  assert.ok(norm && norm.count === pos.count, `${name}: normal count must match position count`);
  assert.ok(uv && uv.count === pos.count, `${name}: uv count must match position count`);
  assert.ok(col && col.count === pos.count, `${name}: color count must match position count`);

  const idx = geom.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  assert.ok(triCount > 0 && Number.isInteger(triCount), `${name}: must contain valid triangles`);

  for (let i = 0; i < pos.array.length; i++) {
    assert.ok(Number.isFinite(pos.array[i]), `${name}: non-finite vertex coordinate at ${i}`);
  }
  for (let i = 0; i < norm.array.length; i++) {
    assert.ok(Number.isFinite(norm.array[i]), `${name}: non-finite normal at ${i}`);
  }
}


function segsIntersect(a: XZ, b: XZ, c: XZ, d: XZ): boolean {
  const cross = (p: XZ, q: XZ, r: XZ) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return ((d1 > 1e-5 && d2 < -1e-5) || (d1 < -1e-5 && d2 > 1e-5)) &&
    ((d3 > 1e-5 && d4 < -1e-5) || (d3 < -1e-5 && d4 > 1e-5));
}

describe("buildProposedIndustrialRoads", () => {
  it("builds 7 clean watertight road layers and diagnostics from M3_ROAD_GRAPH without mutating it", () => {
    const edgeSnapshot = M3_ROAD_GRAPH.edges.length;
    const nodeSnapshot = M3_ROAD_GRAPH.nodes.length;

    const result = buildProposedIndustrialRoads(M3_ROAD_GRAPH);

    assert.equal(M3_ROAD_GRAPH.edges.length, edgeSnapshot);
    assert.equal(M3_ROAD_GRAPH.nodes.length, nodeSnapshot);

    assertValidGeometry("asphalt", result.asphalt);
    assertValidGeometry("gutters", result.gutters);
    assertValidGeometry("curbs", result.curbs);
    assertValidGeometry("sidewalks", result.sidewalks);
    assertValidGeometry("verges", result.verges);
    assertValidGeometry("markings", result.markings);
    assertValidGeometry("iron", result.iron);

    const { stats, splines, filletArcs, sidewalkEdges, crossingZones } = result.diagnostics;
    assert.equal(stats.drawCalls, 7);
    assert.ok(stats.totalTriangles > 1000, `expected substantial geometry, got ${stats.totalTriangles}`);
    assert.equal(splines.length, M3_ROAD_GRAPH.edges.length);
    assert.ok(filletArcs.length > 0, "expected junction corner fillet arcs");
    assert.ok(sidewalkEdges.length > 0, "expected sidewalk edge diagnostics");
    assert.ok(crossingZones.length > 0, "expected purposeful crosswalks");
    assert.ok(stats.filletCount > 0 && filletArcs.length >= stats.filletCount);
    assert.ok(stats.crosswalkCount === crossingZones.length);
    assert.ok(stats.gullyCount > 0, "expected inset storm gullies");
    assert.ok(stats.manholeCount > 0, "expected circular cast-iron manholes");
    assert.ok(stats.repairPatchCount > 0, "expected subtle bitumen repair patches");

    // Invariant 1: Every asphalt and marking vertex normal points upward (+Y)
    const asphNorm = result.asphalt.getAttribute("normal");
    for (let i = 0; i < asphNorm.count; i++) {
      assert.ok(asphNorm.getY(i) > 0.8, `asphalt normal at ${i} should face +Y, got ${asphNorm.getY(i)}`);
    }
    const markNorm = result.markings.getAttribute("normal");
    for (let i = 0; i < markNorm.count; i++) {
      assert.ok(markNorm.getY(i) > 0.8, `markings normal at ${i} should face +Y, got ${markNorm.getY(i)}`);
    }

    // Invariant 2: ZERO curb or sidewalk vertices intrude into any active road carriageway
    const nodePos = new Map(M3_ROAD_GRAPH.nodes.map((n) => [n.id, [n.position[0], n.position[2]] as XZ]));
    const corridors = M3_ROAD_GRAPH.edges.map((e) => ({
      id: e.id,
      a: nodePos.get(e.from)!,
      b: nodePos.get(e.to)!,
      halfW: e.widthM * 0.5,
    }));

    for (const [layerName, geom] of [
      ["curbs", result.curbs],
      ["sidewalks", result.sidewalks],
    ] as const) {
      const pos = geom.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        for (const c of corridors) {
          const dx = c.b[0] - c.a[0];
          const dz = c.b[1] - c.a[1];
          const d2 = dx * dx + dz * dz;
          const t = ((vx - c.a[0]) * dx + (vz - c.a[1]) * dz) / d2;
          if (t <= 0 || t >= 1) continue;
          const d = Math.hypot(vx - (c.a[0] + dx * t), vz - (c.a[1] + dz * t));
          assert.ok(
            d >= c.halfW - 0.05,
            `${layerName} vertex ${i} at (${vx.toFixed(2)}, ${vz.toFixed(2)}) intrudes into road ${c.id} carriageway (dist ${d.toFixed(2)} < halfW ${c.halfW.toFixed(2)})`,
          );
        }
      }
    }

    // Invariant 3: No closed sidewalk perimeter loop self-intersects
    for (let li = 0; li < sidewalkEdges.length; li++) {
      const loop = sidewalkEdges[li];
      const n = loop.length - 1; // last vertex repeats first
      for (let i = 0; i < n; i++) {
        for (let j = i + 2; j < n; j++) {
          if (i === 0 && j === n - 1) continue;
          assert.ok(
            !segsIntersect(loop[i], loop[i + 1], loop[j], loop[j + 1]),
            `sidewalk loop ${li} self-intersects between segments ${i} and ${j}`,
          );
        }
      }
    }

    result.asphalt.dispose();
    result.gutters.dispose();
    result.curbs.dispose();
    result.sidewalks.dispose();
    result.verges.dispose();
    result.markings.dispose();
    result.iron.dispose();
  });
});
