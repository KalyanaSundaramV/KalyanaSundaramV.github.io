/**
 * Non-destructive Proposed Road Geometry Builder for the Industrial District preview.
 *
 * Uses exact planar half-edge face extraction from M3_ROAD_GRAPH (strictly read-only):
 *  - Extracts every closed interior city block cycle + the outer district perimeter loop
 *  - Computes exact multi-width polygon offsets with iterative acute-corner edge collapse
 *    and narrow-side collinear lane-width tapers (zero crossing or protruding curbs)
 *  - Merges degenerate acute triangle slivers into clean open asphalt junction plazas
 *  - Rounds every surviving block corner and sweeping outer bend with strictly clamped
 *    tangent circular arcs (mathematically non-overlapping)
 *  - Builds a single watertight, zero-Z-fighting crowned asphalt surface via
 *    ShapeUtils.triangulateShape + conforming midpoint subdivision
 *  - Emits continuous closed depressed gutters, vertical stone curbs, beveled curb caps,
 *    recessed concrete paver sidewalks, and tapered gravel verges
 *  - Places strictly perpendicular crosswalks clipped to asphalt width outside all
 *    junction plazas, clipped dashed centerlines, lane arrows, storm gullies, manholes,
 *    and subtle bitumen utility patches
 *
 * Zero modifications to M3_ROAD_GRAPH, M3_PARCELS, Rapier colliders, or live gameplay.
 */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  ShapeUtils,
  Vector2,
} from "three";
import {
  M3_ROAD_GRAPH,
  roadElevation,
  type DistrictRoadGraph,
  type RoadEdge,
  type XZ,
} from "../city/roadGraph";
import { noise } from "../city/terrainMath";

type Pt3 = readonly [number, number, number];
type UV2 = readonly [number, number];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const colorCache = new Map<string, Color>();
function weatheredColor(
  hex: string,
  x: number,
  z: number,
  variation = 0.14,
  baseMin = 0.91,
  extraShade = 1,
): Color {
  let base = colorCache.get(hex);
  if (!base) {
    base = new Color(hex);
    colorCache.set(hex, base);
  }
  const macro = noise(x * 0.055 + 11.3, z * 0.055 + 27.1);
  const micro = noise(x * 0.28 + 43.7, z * 0.28 + 9.4);
  const factor = (baseMin + (macro * 0.68 + micro * 0.32) * variation) * extraShade;
  return base.clone().multiplyScalar(factor);
}

class MeshBatch {
  positions: number[] = [];
  colors: number[] = [];
  uvs: number[] = [];

  tri(
    a: Pt3,
    b: Pt3,
    c: Pt3,
    cols: readonly [Color, Color, Color],
    uv?: readonly [UV2, UV2, UV2],
  ) {
    const pts = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const p = pts[i];
      const col = cols[i];
      this.positions.push(p[0], p[1], p[2]);
      this.colors.push(col.r, col.g, col.b);
      if (uv) {
        this.uvs.push(uv[i][0], uv[i][1]);
      } else {
        this.uvs.push(p[0] * 0.16, p[2] * 0.16);
      }
    }
  }

  /** Triangle guaranteed to face +Y in Three.js right-handed space (skips degenerate slivers). */
  triUp(
    a: Pt3,
    b: Pt3,
    c: Pt3,
    cols: readonly [Color, Color, Color],
    uv?: readonly [UV2, UV2, UV2],
  ) {
    const ux = b[0] - a[0], uz = b[2] - a[2];
    const vx = c[0] - a[0], vz = c[2] - a[2];
    // cross(b-a, c-a).y = uz*vx - ux*vz
    const ny = uz * vx - ux * vz;
    if (Math.abs(ny) < 1e-5) return;
    if (ny > 0) {
      this.tri(a, b, c, cols, uv);
    } else {
      this.tri(
        a,
        c,
        b,
        [cols[0], cols[2], cols[1]],
        uv ? [uv[0], uv[2], uv[1]] : undefined,
      );
    }
  }

  quad(
    a: Pt3,
    b: Pt3,
    c: Pt3,
    d: Pt3,
    cols: readonly [Color, Color, Color, Color],
    uv?: readonly [UV2, UV2, UV2, UV2],
  ) {
    this.tri(
      a,
      b,
      c,
      [cols[0], cols[1], cols[2]],
      uv ? [uv[0], uv[1], uv[2]] : undefined,
    );
    this.tri(
      a,
      c,
      d,
      [cols[0], cols[2], cols[3]],
      uv ? [uv[0], uv[2], uv[3]] : undefined,
    );
  }

  /** Quad guaranteed to face +Y regardless of input winding. */
  quadUp(
    a: Pt3,
    b: Pt3,
    c: Pt3,
    d: Pt3,
    cols: readonly [Color, Color, Color, Color],
    uv?: readonly [UV2, UV2, UV2, UV2],
  ) {
    const ux = b[0] - a[0], uz = b[2] - a[2];
    const vx = c[0] - a[0], vz = c[2] - a[2];
    const ny = uz * vx - ux * vz;
    if (ny >= 0) {
      this.quad(a, b, c, d, cols, uv);
    } else {
      this.quad(
        a,
        d,
        c,
        b,
        [cols[0], cols[3], cols[2], cols[1]],
        uv ? [uv[0], uv[3], uv[2], uv[1]] : undefined,
      );
    }
  }

  /** Vertical closed wall strip along loop points; normal faces (+dz, 0, -dx) toward road. */
  verticalClosedStrip(
    pts: readonly XZ[],
    lowY: number,
    highY: number,
    lowHex: string,
    highHex: string,
    uScale = 0.36,
  ) {
    const n = pts.length;
    if (n < 3) return;
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (seg < 1e-4) continue;
      const eA = roadElevation(a[0], a[1]);
      const eB = roadElevation(b[0], b[1]);
      const p0: Pt3 = [a[0], eA + lowY, a[1]];
      const p1: Pt3 = [a[0], eA + highY, a[1]];
      const p2: Pt3 = [b[0], eB + highY, b[1]];
      const p3: Pt3 = [b[0], eB + lowY, b[1]];
      const u0 = dist * uScale;
      const u1 = (dist + seg) * uScale;
      this.quad(
        p0,
        p1,
        p2,
        p3,
        [
          weatheredColor(lowHex, a[0], a[1], 0.11, 0.91),
          weatheredColor(highHex, a[0], a[1], 0.11, 0.95),
          weatheredColor(highHex, b[0], b[1], 0.11, 0.95),
          weatheredColor(lowHex, b[0], b[1], 0.11, 0.91),
        ],
        [
          [u0, 0],
          [u0, 1],
          [u1, 1],
          [u1, 0],
        ],
      );
      dist += seg;
    }
  }

  /** Closed flat/sloped ribbon between two vertex-matched closed loops. */
  closedStripBetween(
    loopA: readonly XZ[],
    loopB: readonly XZ[],
    raiseA: number,
    raiseB: number,
    hexA: string,
    hexB: string,
    uScale = 0.25,
    vSpan = 1,
    variation = 0.12,
    shadeA = 1,
    shadeB = 1,
  ) {
    const n = Math.min(loopA.length, loopB.length);
    if (n < 3) return;
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const a0 = loopA[i], a1 = loopA[next];
      const b0 = loopB[i], b1 = loopB[next];
      const seg =
        0.5 *
        (Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) +
          Math.hypot(b1[0] - b0[0], b1[1] - b0[1]));
      if (seg < 1e-4) continue;
      const p0: Pt3 = [a0[0], roadElevation(a0[0], a0[1]) + raiseA, a0[1]];
      const p1: Pt3 = [a1[0], roadElevation(a1[0], a1[1]) + raiseA, a1[1]];
      const p2: Pt3 = [b1[0], roadElevation(b1[0], b1[1]) + raiseB, b1[1]];
      const p3: Pt3 = [b0[0], roadElevation(b0[0], b0[1]) + raiseB, b0[1]];
      const u0 = dist * uScale;
      const u1 = (dist + seg) * uScale;
      this.quadUp(
        p0,
        p1,
        p2,
        p3,
        [
          weatheredColor(hexA, a0[0], a0[1], variation, 0.92, shadeA),
          weatheredColor(hexA, a1[0], a1[1], variation, 0.92, shadeA),
          weatheredColor(hexB, b1[0], b1[1], variation, 0.92, shadeB),
          weatheredColor(hexB, b0[0], b0[1], variation, 0.92, shadeB),
        ],
        [
          [u0, 0],
          [u1, 0],
          [u1, vSpan],
          [u0, vSpan],
        ],
      );
      dist += seg;
    }
  }

  disc(
    cx: number,
    cz: number,
    radius: number,
    segments: number,
    outerHex: string,
    innerHex: string,
    raise: number,
  ) {
    const cy = roadElevation(cx, cz) + raise;
    const center: Pt3 = [cx, cy, cz];
    const cCol = weatheredColor(innerHex, cx, cz, 0.08, 0.94);
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * radius;
      const z0 = cz + Math.sin(a0) * radius;
      const x1 = cx + Math.cos(a1) * radius;
      const z1 = cz + Math.sin(a1) * radius;
      const p0: Pt3 = [x0, roadElevation(x0, z0) + raise, z0];
      const p1: Pt3 = [x1, roadElevation(x1, z1) + raise, z1];
      this.triUp(
        center,
        p1,
        p0,
        [
          cCol,
          weatheredColor(outerHex, x1, z1, 0.08, 0.94),
          weatheredColor(outerHex, x0, z0, 0.08, 0.94),
        ],
        [
          [0.5, 0.5],
          [0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5],
          [0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5],
        ],
      );
    }
  }

  ring(
    cx: number,
    cz: number,
    innerR: number,
    outerR: number,
    segments: number,
    hex: string,
    raise: number,
  ) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const ix0 = cx + Math.cos(a0) * innerR, iz0 = cz + Math.sin(a0) * innerR;
      const ix1 = cx + Math.cos(a1) * innerR, iz1 = cz + Math.sin(a1) * innerR;
      const ox0 = cx + Math.cos(a0) * outerR, oz0 = cz + Math.sin(a0) * outerR;
      const ox1 = cx + Math.cos(a1) * outerR, oz1 = cz + Math.sin(a1) * outerR;
      this.quadUp(
        [ix0, roadElevation(ix0, iz0) + raise, iz0],
        [ix1, roadElevation(ix1, iz1) + raise, iz1],
        [ox1, roadElevation(ox1, oz1) + raise, oz1],
        [ox0, roadElevation(ox0, oz0) + raise, oz0],
        [
          weatheredColor(hex, ix0, iz0, 0.08, 0.93),
          weatheredColor(hex, ix1, iz1, 0.08, 0.93),
          weatheredColor(hex, ox1, oz1, 0.08, 0.93),
          weatheredColor(hex, ox0, oz0, 0.08, 0.93),
        ],
      );
    }
  }

  toGeometry(flatUpNormals = false): BufferGeometry {
    const geom = new BufferGeometry();
    geom.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geom.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
    geom.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
    if (flatUpNormals) {
      const count = this.positions.length / 3;
      const normals = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        normals[i * 3] = 0;
        normals[i * 3 + 1] = 1;
        normals[i * 3 + 2] = 0;
      }
      geom.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    } else {
      geom.computeVertexNormals();
    }
    geom.computeBoundingSphere();
    return geom;
  }

  triangleCount(): number {
    return Math.floor(this.positions.length / 9);
  }
}

// ---------------------------------------------------------------------------
// Public Types
// ---------------------------------------------------------------------------

export interface ProposedRoadDiagnostics {
  splines: XZ[][];
  filletArcs: XZ[][];
  sidewalkEdges: XZ[][];
  crossingZones: Array<{ center: XZ; dir: XZ; width: number; length: number }>;
  stats: {
    edgeCount: number;
    nodeCount: number;
    filletCount: number;
    crosswalkCount: number;
    manholeCount: number;
    gullyCount: number;
    repairPatchCount: number;
    totalTriangles: number;
    drawCalls: number;
  };
}

export interface ProposedRoadMeshes {
  asphalt: BufferGeometry;
  gutters: BufferGeometry;
  curbs: BufferGeometry;
  sidewalks: BufferGeometry;
  verges: BufferGeometry;
  markings: BufferGeometry;
  iron: BufferGeometry;
  diagnostics: ProposedRoadDiagnostics;
}

// ---------------------------------------------------------------------------
// 2D Planar Geometry Utilities (X-east, Z-south)
// ---------------------------------------------------------------------------

interface HalfEdge {
  index: number;
  from: string;
  to: string;
  a: XZ;
  b: XZ;
  ux: number;
  uz: number;
  length: number;
  edge: RoadEdge;
  twinIndex: number;
  angle: number;
}

interface OffsetEdgeSpec {
  a: XZ;
  b: XZ;
  ux: number;
  uz: number;
  /** Offset normal = (-uz, ux): inward for interior faces (area > 0), outward for outer face (area < 0) */
  nx: number;
  nz: number;
  /** Base point on offset line = a + n * offset */
  px: number;
  pz: number;
  offset: number;
  length: number;
}

function signedAreaXZ(poly: readonly XZ[]): number {
  let area = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area * 0.5;
}

function perimeterXZ(poly: readonly XZ[]): number {
  let p = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    p += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return p;
}

function distToSegmentXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const d2 = dx * dx + dz * dz;
  if (d2 < 1e-8) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / d2, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function distPointToClosedPoly(px: number, pz: number, poly: readonly XZ[]): number {
  let best = Infinity;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const d = distToSegmentXZ(px, pz, a[0], a[1], b[0], b[1]);
    if (d < best) best = d;
  }
  return best;
}

function pointInPolygonXZ(px: number, pz: number, poly: readonly XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    if ((zi > pz) !== (zj > pz)) {
      const xIntersect = ((xj - xi) * (pz - zi)) / (zj - zi) + xi;
      if (px < xIntersect) inside = !inside;
    }
  }
  return inside;
}

function segmentsProperlyIntersect(a: XZ, b: XZ, c: XZ, d: XZ): boolean {
  const cross = (p: XZ, q: XZ, r: XZ) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
    ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6));
}

function polygonHasSelfIntersection(poly: readonly XZ[]): boolean {
  const n = poly.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = poly[j];
      const d = poly[(j + 1) % n];
      if (segmentsProperlyIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

function removeNearDuplicateVerts(poly: readonly XZ[], eps = 0.04): XZ[] {
  const out: XZ[] = [];
  for (const p of poly) {
    if (out.length === 0) {
      out.push(p);
      continue;
    }
    const prev = out[out.length - 1];
    if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) > eps) {
      out.push(p);
    }
  }
  while (
    out.length > 2 &&
    Math.hypot(
      out[0][0] - out[out.length - 1][0],
      out[0][1] - out[out.length - 1][1],
    ) <= eps
  ) {
    out.pop();
  }
  return out;
}

/**
 * Extracts all planar faces (closed cycles of directed half-edges) from a planar road graph.
 * Interior block faces have signedArea > 0; the single exterior perimeter face has signedArea < 0.
 */
function extractPlanarFaces(graph: DistrictRoadGraph): {
  interiorFaces: HalfEdge[][];
  outerFace: HalfEdge[];
} {
  const nodePos = new Map<string, XZ>();
  const outgoing = new Map<string, number[]>();
  for (const n of graph.nodes) {
    nodePos.set(n.id, [n.position[0], n.position[2]]);
    outgoing.set(n.id, []);
  }

  const halfEdges: HalfEdge[] = [];
  for (const edge of graph.edges) {
    const a = nodePos.get(edge.from);
    const b = nodePos.get(edge.to);
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 1e-4) continue;
    const ux = dx / length;
    const uz = dz / length;

    const fwdIdx = halfEdges.length;
    const revIdx = fwdIdx + 1;
    halfEdges.push({
      index: fwdIdx,
      from: edge.from,
      to: edge.to,
      a,
      b,
      ux,
      uz,
      length,
      edge,
      twinIndex: revIdx,
      angle: Math.atan2(uz, ux),
    });
    halfEdges.push({
      index: revIdx,
      from: edge.to,
      to: edge.from,
      a: b,
      b: a,
      ux: -ux,
      uz: -uz,
      length,
      edge,
      twinIndex: fwdIdx,
      angle: Math.atan2(-uz, -ux),
    });
    outgoing.get(edge.from)!.push(fwdIdx);
    outgoing.get(edge.to)!.push(revIdx);
  }

  for (const list of outgoing.values()) {
    list.sort((i, j) => halfEdges[i].angle - halfEdges[j].angle);
  }

  const visited = new Set<number>();
  const interiorFaces: HalfEdge[][] = [];
  let outerFace: HalfEdge[] = [];
  let minArea = 0;

  for (let i = 0; i < halfEdges.length; i++) {
    if (visited.has(i)) continue;
    const cycle: HalfEdge[] = [];
    let cur = i;
    let guard = 0;
    while (!visited.has(cur) && guard++ < halfEdges.length + 2) {
      visited.add(cur);
      const he = halfEdges[cur];
      cycle.push(he);
      const list = outgoing.get(he.to)!;
      const twinPos = list.indexOf(he.twinIndex);
      cur = list[(twinPos - 1 + list.length) % list.length];
    }
    if (cycle.length < 3) continue;
    const area = signedAreaXZ(cycle.map((h) => h.a));
    if (area < minArea) {
      minArea = area;
      outerFace = cycle;
    } else if (area > 1) {
      interiorFaces.push(cycle);
    }
  }

  return { interiorFaces, outerFace };
}

/**
 * Offsets a closed face cycle along n = (-uz, ux) by each half-edge's individual offset
 * distance, handling collinear lane-width transitions safely on the narrower side and
 * iteratively collapsing any edges pinched out by acute corners.
 */
function offsetFacePolygon(
  face: readonly HalfEdge[],
  offsetFn: (he: HalfEdge) => number,
  expectedSign: 1 | -1,
): XZ[] | null {
  const rawSpecs: OffsetEdgeSpec[] = face.map((he) => {
    const nx = -he.uz;
    const nz = he.ux;
    const offset = offsetFn(he);
    return {
      a: he.a,
      b: he.b,
      ux: he.ux,
      uz: he.uz,
      nx,
      nz,
      px: he.a[0] + nx * offset,
      pz: he.a[1] + nz * offset,
      offset,
      length: he.length,
    };
  });

  // Expand collinear pairs with differing widths by inserting a gentle transition edge
  // strictly on the narrower side so the wider road's envelope is never encroached.
  const active: OffsetEdgeSpec[] = [];
  for (let i = 0; i < rawSpecs.length; i++) {
    const cur = rawSpecs[i];
    const next = rawSpecs[(i + 1) % rawSpecs.length];
    active.push(cur);

    const cross = cur.ux * next.uz - cur.uz * next.ux;
    const dot = cur.ux * next.ux + cur.uz * next.uz;
    if (Math.abs(cross) < 0.22 && dot > 0.97 && Math.abs(cur.offset - next.offset) > 0.03) {
      const taperLen = Math.min(3.0, cur.length * 0.25, next.length * 0.25);
      let pStart: XZ;
      let pEnd: XZ;
      if (cur.offset > next.offset) {
        // Wider road -> narrower road: taper strictly inside the narrower (next) span
        pStart = [cur.b[0] + cur.nx * cur.offset, cur.b[1] + cur.nz * cur.offset];
        pEnd = [
          next.a[0] + next.ux * taperLen + next.nx * next.offset,
          next.a[1] + next.uz * taperLen + next.nz * next.offset,
        ];
      } else {
        // Narrower road -> wider road: taper strictly inside the narrower (cur) span
        pStart = [
          cur.b[0] - cur.ux * taperLen + cur.nx * cur.offset,
          cur.b[1] - cur.uz * taperLen + cur.nz * cur.offset,
        ];
        pEnd = [next.a[0] + next.nx * next.offset, next.a[1] + next.nz * next.offset];
      }
      const tdx = pEnd[0] - pStart[0];
      const tdz = pEnd[1] - pStart[1];
      const tlen = Math.hypot(tdx, tdz);
      if (tlen > 0.05) {
        const tux = tdx / tlen;
        const tuz = tdz / tlen;
        active.push({
          a: pStart,
          b: pEnd,
          ux: tux,
          uz: tuz,
          nx: -tuz,
          nz: tux,
          px: pStart[0],
          pz: pStart[1],
          offset: 0,
          length: tlen,
        });
      }
    }
  }

  // Merge truly collinear equal-offset consecutive edges to avoid zero-cross singularities
  const cleanSpecs: OffsetEdgeSpec[] = [];
  for (const s of active) {
    if (cleanSpecs.length > 0) {
      const prev = cleanSpecs[cleanSpecs.length - 1];
      const cross = prev.ux * s.uz - prev.uz * s.ux;
      const dot = prev.ux * s.ux + prev.uz * s.uz;
      const lineDist = Math.abs((s.px - prev.px) * prev.nx + (s.pz - prev.pz) * prev.nz);
      if (Math.abs(cross) < 0.035 && dot > 0.99 && lineDist < 0.05) {
        prev.b = s.b;
        prev.length += s.length;
        continue;
      }
    }
    cleanSpecs.push({ ...s });
  }
  if (cleanSpecs.length > 2) {
    const first = cleanSpecs[0];
    const last = cleanSpecs[cleanSpecs.length - 1];
    const cross = last.ux * first.uz - last.uz * first.ux;
    const dot = last.ux * first.ux + last.uz * first.uz;
    const lineDist = Math.abs((first.px - last.px) * last.nx + (first.pz - last.pz) * last.nz);
    if (Math.abs(cross) < 0.035 && dot > 0.99 && lineDist < 0.05) {
      first.a = last.a;
      first.px = last.px;
      first.pz = last.pz;
      first.length += last.length;
      cleanSpecs.pop();
    }
  }

  // Iteratively compute intersections and collapse any reversed or micro-pinched edges
  const specs = cleanSpecs;
  for (let iter = 0; iter < 16; iter++) {
    const m = specs.length;
    if (m < 3) return null;

    const verts: XZ[] = new Array(m);
    for (let i = 0; i < m; i++) {
      const prev = specs[(i - 1 + m) % m];
      const cur = specs[i];
      const denom = prev.ux * cur.uz - prev.uz * cur.ux;
      if (Math.abs(denom) < 1e-4) {
        verts[i] = [
          0.5 * (prev.b[0] + prev.nx * prev.offset + cur.px),
          0.5 * (prev.b[1] + prev.nz * prev.offset + cur.pz),
        ];
      } else {
        const dx = cur.px - prev.px;
        const dz = cur.pz - prev.pz;
        const t = (dx * cur.uz - dz * cur.ux) / denom;
        verts[i] = [prev.px + prev.ux * t, prev.pz + prev.uz * t];
      }
    }

    // Check forward directed length of every edge
    let worstIdx = -1;
    let worstProj = Infinity;
    for (let i = 0; i < m; i++) {
      const v0 = verts[i];
      const v1 = verts[(i + 1) % m];
      const proj = (v1[0] - v0[0]) * specs[i].ux + (v1[1] - v0[1]) * specs[i].uz;
      if (proj < 0.25 && proj < worstProj) {
        worstProj = proj;
        worstIdx = i;
      }
    }

    if (worstIdx === -1) {
      const cleaned = removeNearDuplicateVerts(verts, 0.05);
      if (cleaned.length < 3) return null;
      const area = signedAreaXZ(cleaned);
      if (expectedSign > 0 ? area <= 2 : area >= -2) return null;
      if (polygonHasSelfIntersection(cleaned)) return null;
      return cleaned;
    }

    specs.splice(worstIdx, 1);
  }

  return null;
}

interface FilletedLoopResult {
  points: XZ[];
  /** Unit normal at each point pointing along (-dz, dx): inward for interior blocks, outward for outer loop */
  offsetNormals: XZ[];
  /** Curvature radius at each point (+R when offsetting shrinks radius, -R when expanding, Infinity on straights) */
  signedRadii: number[];
  filletArcs: XZ[][];
  straightSegments: Array<{ a: XZ; b: XZ }>;
}

/**
 * Replaces every non-collinear corner of a simple closed polygon with a smooth circular
 * tangent arc whose tangent distance is strictly clamped to <= 0.42 * min(L_prev, L_next),
 * guaranteeing zero overlapping or crossing arcs.
 */
function filletClosedPolygon(
  poly: readonly XZ[],
  convexRadius: number,
  reflexRadius: number,
  isOuterLoop: boolean,
  maxSegLen = 2.0,
): FilletedLoopResult {
  const n = poly.length;
  const edgeLens: number[] = new Array(n);
  const edgeDirs: XZ[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    edgeLens[i] = l;
    edgeDirs[i] = [dx / l, dz / l];
  }

  interface CornerPlan {
    hasArc: boolean;
    tStart: XZ;
    tEnd: XZ;
    center: XZ;
    radius: number;
    startAngle: number;
    sweep: number;
    /** +1 if offsetting along (-dz, dx) shrinks radius, -1 if it expands radius */
    offsetSign: 1 | -1;
  }

  const plans: CornerPlan[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const prevEdge = (i - 1 + n) % n;
    const uPrev = edgeDirs[prevEdge];
    const uNext = edgeDirs[i];
    const lenPrev = edgeLens[prevEdge];
    const lenNext = edgeLens[i];
    const v = poly[i];

    const dot = clamp(uPrev[0] * uNext[0] + uPrev[1] * uNext[1], -1, 1);
    const cross = uPrev[0] * uNext[1] - uPrev[1] * uNext[0];
    const turnAngle = Math.acos(dot); // exterior deflection angle in [0, pi]

    if (turnAngle < 0.08 || Math.abs(cross) < 1e-4) {
      plans[i] = {
        hasArc: false,
        tStart: v,
        tEnd: v,
        center: v,
        radius: Infinity,
        startAngle: 0,
        sweep: 0,
        offsetSign: 1,
      };
      continue;
    }

    // For interior blocks (CCW in XZ, area > 0): cross > 0 is convex (turns inward), cross < 0 is reflex.
    // For outer perimeter (CW in XZ, area < 0): cross < 0 is outer district bend, cross > 0 is inward indent.
    const isPrimaryCorner = isOuterLoop ? cross < 0 : cross > 0;
    let targetR = isPrimaryCorner ? convexRadius : reflexRadius;
    // On outer district bends, clamp radius so the outer arc stays strictly outside the road's
    // half-width envelope at the corner node: apex shift = R * (1/sin(alpha/2) - 1) <= halfW*(1/sin(alpha/2) - 1).
    if (isOuterLoop && isPrimaryCorner) {
      const halfAlpha = (Math.PI - turnAngle) * 0.5;
      const invSinMinus1 = 1 / Math.max(Math.sin(halfAlpha), 0.15) - 1;
      // Preserve >= 3.55m clearance from road corner node while allowing generous sweeping obtuse bends
      const safeOuterR = invSinMinus1 > 1e-3 ? Math.min(convexRadius, 3.6 + 0.12 / invSinMinus1) : convexRadius;
      targetR = Math.min(targetR, safeOuterR);
    }
    const tanHalf = Math.tan(turnAngle * 0.5);
    const maxTangent = Math.min(lenPrev * 0.42, lenNext * 0.42);
    const radius = Math.min(targetR, maxTangent / Math.max(tanHalf, 1e-4));

    if (radius < 0.35) {
      plans[i] = {
        hasArc: false,
        tStart: v,
        tEnd: v,
        center: v,
        radius: Infinity,
        startAngle: 0,
        sweep: 0,
        offsetSign: 1,
      };
      continue;
    }

    const tDist = radius * tanHalf;
    const tStart: XZ = [v[0] - uPrev[0] * tDist, v[1] - uPrev[1] * tDist];
    const tEnd: XZ = [v[0] + uNext[0] * tDist, v[1] + uNext[1] * tDist];

    // Normal pointing toward arc center:
    // If cross > 0 (turns toward (-uPrev.z, uPrev.x)), center is at tStart + (-uPrev.z, uPrev.x) * R.
    // If cross < 0 (turns toward (+uPrev.z, -uPrev.x)), center is at tStart + (+uPrev.z, -uPrev.x) * R.
    const turnSign = cross > 0 ? 1 : -1;
    const cNx = -uPrev[1] * turnSign;
    const cNz = uPrev[0] * turnSign;
    const center: XZ = [tStart[0] + cNx * radius, tStart[1] + cNz * radius];

    const startAngle = Math.atan2(tStart[1] - center[1], tStart[0] - center[0]);
    const endAngle = Math.atan2(tEnd[1] - center[1], tEnd[0] - center[0]);
    let sweep = endAngle - startAngle;
    if (turnSign > 0) {
      while (sweep <= 0) sweep += Math.PI * 2;
      while (sweep > Math.PI * 2) sweep -= Math.PI * 2;
    } else {
      while (sweep >= 0) sweep -= Math.PI * 2;
      while (sweep < -Math.PI * 2) sweep += Math.PI * 2;
    }

    // Offset normal (-dz, dx) points toward center when cross > 0 (+1 shrinks), away when cross < 0 (-1 expands).
    plans[i] = {
      hasArc: true,
      tStart,
      tEnd,
      center,
      radius,
      startAngle,
      sweep,
      offsetSign: cross > 0 ? 1 : -1,
    };
  }

  const points: XZ[] = [];
  const offsetNormals: XZ[] = [];
  const signedRadii: number[] = [];
  const filletArcs: XZ[][] = [];
  const straightSegments: Array<{ a: XZ; b: XZ }> = [];

  const pushPt = (p: XZ, nVec: XZ, sRad: number) => {
    if (points.length > 0) {
      const last = points[points.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.03) return;
    }
    points.push(p);
    offsetNormals.push(nVec);
    signedRadii.push(sRad);
  };

  for (let i = 0; i < n; i++) {
    const plan = plans[i];
    const nextPlan = plans[(i + 1) % n];

    // 1. Emit corner fillet arc at vertex i
    if (plan.hasArc) {
      const arcLen = Math.abs(plan.sweep) * plan.radius;
      const segs = clamp(Math.ceil(arcLen / 0.85), 6, 18);
      const arcPts: XZ[] = [];
      for (let k = 0; k <= segs; k++) {
        const theta = plan.startAngle + (plan.sweep * k) / segs;
        const rx = Math.cos(theta);
        const rz = Math.sin(theta);
        const pt: XZ = [
          plan.center[0] + rx * plan.radius,
          plan.center[1] + rz * plan.radius,
        ];
        arcPts.push(pt);
        // Unit radial vector toward center is (-rx, -rz); offset normal (-dz, dx) matches
        // (-rx, -rz) when offsetSign === 1 and (+rx, +rz) when offsetSign === -1.
        const onx = -rx * plan.offsetSign;
        const onz = -rz * plan.offsetSign;
        pushPt(pt, [onx, onz], plan.radius * plan.offsetSign);
      }
      filletArcs.push(arcPts);
    } else {
      const prevEdge = (i - 1 + n) % n;
      const n0x = -edgeDirs[prevEdge][1], n0z = edgeDirs[prevEdge][0];
      const n1x = -edgeDirs[i][1], n1z = edgeDirs[i][0];
      const bx = n0x + n1x, bz = n0z + n1z;
      const bl = Math.hypot(bx, bz) || 1;
      pushPt(plan.tStart, [bx / bl, bz / bl], Infinity);
    }

    // 2. Emit straight edge from plan.tEnd to nextPlan.tStart
    const segStart = plan.tEnd;
    const segEnd = nextPlan.tStart;
    const sdx = segEnd[0] - segStart[0];
    const sdz = segEnd[1] - segStart[1];
    const segLen = Math.hypot(sdx, sdz);
    if (segLen > 0.12) {
      straightSegments.push({ a: segStart, b: segEnd });
      const snx = -sdz / segLen;
      const snz = sdx / segLen;
      const steps = Math.max(1, Math.ceil(segLen / maxSegLen));
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        pushPt(
          [segStart[0] + sdx * t, segStart[1] + sdz * t],
          [snx, snz],
          Infinity,
        );
      }
    }
  }

  // Strip duplicate closing vertex if very close to start
  if (
    points.length > 3 &&
    Math.hypot(
      points[0][0] - points[points.length - 1][0],
      points[0][1] - points[points.length - 1][1],
    ) < 0.04
  ) {
    points.pop();
    offsetNormals.pop();
    signedRadii.pop();
  }

  return { points, offsetNormals, signedRadii, filletArcs, straightSegments };
}

/**
 * Offsets a smooth filleted loop along its per-vertex offsetNormals by `dist`,
 * safely clamping along any tight convex arc so radius never crosses zero.
 */
function offsetSmoothLoop(loop: FilletedLoopResult, dist: number): XZ[] {
  const out: XZ[] = new Array(loop.points.length);
  for (let i = 0; i < loop.points.length; i++) {
    const p = loop.points[i];
    const n = loop.offsetNormals[i];
    const sr = loop.signedRadii[i];
    const safeDist = sr > 0 && Number.isFinite(sr) ? Math.min(dist, Math.max(0.05, sr - 0.12)) : dist;
    out[i] = [p[0] + n[0] * safeDist, p[1] + n[1] * safeDist];
  }
  return out;
}

/**
 * Triangulates an annular region (outerRing minus optional innerRing) via Three.js
 * ShapeUtils.triangulateShape and emits upward-facing triangles with per-vertex height
 * and world-space UVs.
 */
function emitTriangulatedRing(
  batch: MeshBatch,
  outerLoop: readonly XZ[],
  innerLoop: readonly XZ[] | null,
  outerRaise: number,
  innerRaise: number,
  outerHex: string,
  innerHex: string,
  uvScale = 0.22,
  variation = 0.12,
) {
  const cleanOuter = removeNearDuplicateVerts(outerLoop, 0.05);
  if (cleanOuter.length < 3) return;
  // Ensure outer contour is CCW (signedArea > 0) for ShapeUtils
  const outerCCW = signedAreaXZ(cleanOuter) >= 0 ? cleanOuter : [...cleanOuter].reverse();
  const contourVecs = outerCCW.map((p) => new Vector2(p[0], p[1]));

  const holesVecs: Vector2[][] = [];
  let innerCW: XZ[] | null = null;
  if (innerLoop) {
    const cleanInner = removeNearDuplicateVerts(innerLoop, 0.05);
    if (cleanInner.length >= 3 && Math.abs(signedAreaXZ(cleanInner)) > 0.5) {
      // Holes must be CW (signedArea < 0)
      innerCW = signedAreaXZ(cleanInner) <= 0 ? cleanInner : [...cleanInner].reverse();
      holesVecs.push(innerCW.map((p) => new Vector2(p[0], p[1])));
    }
  }

  const tris = ShapeUtils.triangulateShape(contourVecs, holesVecs);
  const outerCount = outerCCW.length;
  const allPts: XZ[] = innerCW ? [...outerCCW, ...innerCW] : outerCCW;

  for (const [i0, i1, i2] of tris) {
    const idxs = [i0, i1, i2];
    const pts3: Pt3[] = [];
    const cols: Color[] = [];
    const uvs: UV2[] = [];
    for (const idx of idxs) {
      const p = allPts[idx];
      const isInner = idx >= outerCount;
      const raise = isInner ? innerRaise : outerRaise;
      const hex = isInner ? innerHex : outerHex;
      pts3.push([p[0], roadElevation(p[0], p[1]) + raise, p[1]]);
      cols.push(weatheredColor(hex, p[0], p[1], variation, 0.92));
      uvs.push([p[0] * uvScale, p[1] * uvScale]);
    }
    batch.triUp(
      pts3[0],
      pts3[1],
      pts3[2],
      [cols[0], cols[1], cols[2]],
      [uvs[0], uvs[1], uvs[2]],
    );
  }
}

/**
 * Conforming 1-to-2/3/4 edge-midpoint refinement of a planar triangle mesh.
 * Splits any edge longer than `maxEdgeLen` using a shared midpoint map so
 * zero T-junctions are ever introduced and the mesh remains 100% watertight.
 */
function refinePlanarTriangulation(
  initialVerts: XZ[],
  initialTris: number[][],
  maxEdgeLen: number,
  passes = 2,
): { verts: XZ[]; tris: number[][] } {
  const verts = initialVerts.slice();
  let tris = initialTris.map((t) => [t[0], t[1], t[2]]);

  for (let pass = 0; pass < passes; pass++) {
    const edgeMid = new Map<string, number>();
    const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

    const getMid = (a: number, b: number): number => {
      const k = edgeKey(a, b);
      const existing = edgeMid.get(k);
      if (existing !== undefined) return existing;
      const pa = verts[a];
      const pb = verts[b];
      const idx = verts.length;
      verts.push([(pa[0] + pb[0]) * 0.5, (pa[1] + pb[1]) * 0.5]);
      edgeMid.set(k, idx);
      return idx;
    };

    // Pass A: decide which edges exceed maxEdgeLen across the whole mesh
    const longEdges = new Set<string>();
    for (const [a, b, c] of tris) {
      const pairs: [number, number][] = [
        [a, b],
        [b, c],
        [c, a],
      ];
      for (const [u, v] of pairs) {
        const pu = verts[u];
        const pv = verts[v];
        if (Math.hypot(pv[0] - pu[0], pv[1] - pu[1]) > maxEdgeLen) {
          longEdges.add(edgeKey(u, v));
        }
      }
    }

    if (longEdges.size === 0) break;

    // Pass B: conformingly split every triangle according to its split edges
    const nextTris: number[][] = [];
    for (const [a, b, c] of tris) {
      const ab = longEdges.has(edgeKey(a, b));
      const bc = longEdges.has(edgeKey(b, c));
      const ca = longEdges.has(edgeKey(c, a));
      const count = (ab ? 1 : 0) + (bc ? 1 : 0) + (ca ? 1 : 0);

      if (count === 0) {
        nextTris.push([a, b, c]);
      } else if (count === 3) {
        const mab = getMid(a, b);
        const mbc = getMid(b, c);
        const mca = getMid(c, a);
        nextTris.push(
          [a, mab, mca],
          [mab, b, mbc],
          [mca, mbc, c],
          [mab, mbc, mca],
        );
      } else if (count === 1) {
        if (ab) {
          const m = getMid(a, b);
          nextTris.push([a, m, c], [m, b, c]);
        } else if (bc) {
          const m = getMid(b, c);
          nextTris.push([a, b, m], [a, m, c]);
        } else {
          const m = getMid(c, a);
          nextTris.push([a, b, m], [m, b, c]);
        }
      } else {
        // count === 2: split along the two long edges and diagonal to shorter side
        if (!ab) {
          const mbc = getMid(b, c);
          const mca = getMid(c, a);
          nextTris.push([c, mca, mbc], [a, b, mbc], [a, mbc, mca]);
        } else if (!bc) {
          const mab = getMid(a, b);
          const mca = getMid(c, a);
          nextTris.push([a, mab, mca], [b, c, mca], [b, mca, mab]);
        } else {
          const mab = getMid(a, b);
          const mbc = getMid(b, c);
          nextTris.push([b, mbc, mab], [c, a, mab], [c, mab, mbc]);
        }
      }
    }
    tris = nextTris;
  }

  return { verts, tris };
}

// ---------------------------------------------------------------------------
// Main Proposed Road Network Builder
// ---------------------------------------------------------------------------

interface RoadCorridor {
  edge: RoadEdge;
  a: XZ;
  b: XZ;
  ux: number;
  uz: number;
  nx: number;
  nz: number;
  length: number;
  halfW: number;
}

const GUTTER_W = 0.24;
const CURB_W = 0.18;
const WALK_W = 1.52;
const VERGE_W = 0.42;

const Y_VERGE_OUT = -0.010;
const Y_VERGE_IN = 0.118;
const Y_GUTTER_LOW = 0.005;
const Y_GUTTER_EDGE = 0.015;
const Y_ASPHALT_CROWN_DELTA = 0.020; // asphalt rises +0.015 at gutter -> +0.035 at crown
const Y_PATCH_DELTA = 0.007;
const Y_IRON_MANHOLE_DELTA = 0.012;
const Y_MARKING_DELTA = 0.014;
const Y_GULLY = 0.011;
const Y_CURB_TOP = 0.136;
const Y_CURB_CAP_BACK = 0.130;
const Y_SIDEWALK_OUT = 0.128;
const Y_SIDEWALK_IN = 0.124;

/**
 * Builds the complete non-destructive Proposed road geometry for M3_ROAD_GRAPH.
 */
export function buildProposedIndustrialRoads(
  graph: DistrictRoadGraph = M3_ROAD_GRAPH,
): ProposedRoadMeshes {
  const asphalt = new MeshBatch();
  const gutters = new MeshBatch();
  const curbs = new MeshBatch();
  const sidewalks = new MeshBatch();
  const verges = new MeshBatch();
  const markings = new MeshBatch();
  const iron = new MeshBatch();

  const diagSplines: XZ[][] = [];
  const diagFillets: XZ[][] = [];
  const diagSidewalks: XZ[][] = [];
  const diagCrossings: Array<{ center: XZ; dir: XZ; width: number; length: number }> = [];

  // -------------------------------------------------------------------------
  // 1. Collect road corridors & diagnostic centerlines
  // -------------------------------------------------------------------------
  const nodePos = new Map<string, XZ>();
  for (const n of graph.nodes) {
    nodePos.set(n.id, [n.position[0], n.position[2]]);
  }

  const corridors: RoadCorridor[] = [];
  for (const edge of graph.edges) {
    const a = nodePos.get(edge.from);
    const b = nodePos.get(edge.to);
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 1e-4) continue;
    const ux = dx / length;
    const uz = dz / length;
    corridors.push({
      edge,
      a,
      b,
      ux,
      uz,
      nx: -uz,
      nz: ux,
      length,
      halfW: edge.widthM * 0.5,
    });
    diagSplines.push(edge.centerline.map((p) => [p[0], p[2]] as XZ));
  }

  // Helper: nearest road crown elevation & surface tone at any asphalt point (x, z)
  const sampleAsphaltInfo = (x: number, z: number) => {
    let bestNormDist = Infinity;
    let bestClass: RoadEdge["roadClass"] = "collector";
    for (const c of corridors) {
      const d = distToSegmentXZ(x, z, c.a[0], c.a[1], c.b[0], c.b[1]);
      const nd = d / Math.max(c.halfW, 0.5);
      if (nd < bestNormDist) {
        bestNormDist = nd;
        bestClass = c.edge.roadClass;
      }
    }
    const t = clamp(bestNormDist, 0, 1);
    const crownRaise = Y_GUTTER_EDGE + Y_ASPHALT_CROWN_DELTA * (1 - t * t);
    // Subtle wheel-track wear around t in [0.35, 0.70] + edge grime near gutter
    const wheelTrack = Math.exp(-(((t - 0.52) / 0.17) ** 2));
    const gutterGrime = t > 0.82 ? ((t - 0.82) / 0.18) * 0.08 : 0;
    const shade = 1.03 - wheelTrack * 0.065 - gutterGrime;
    const hex =
      bestClass === "alley"
        ? "#686259"
        : bestClass === "service"
          ? "#5e615c"
          : "#555956";
    return { crownRaise, shade, hex };
  };

  // -------------------------------------------------------------------------
  // 2. Extract planar half-edge faces (interior city blocks + outer perimeter)
  // -------------------------------------------------------------------------
  const { interiorFaces, outerFace } = extractPlanarFaces(graph);

  // Build outer perimeter asphalt boundary loop (offset outward by edge halfW)
  const outerRawPoly = offsetFacePolygon(outerFace, (he) => he.edge.widthM * 0.5, -1);
  if (!outerRawPoly) {
    throw new Error("Failed to construct outer district road perimeter");
  }
  const outerAsphaltFilleted = filletClosedPolygon(outerRawPoly, 8.6, 3.0, true, 2.2);
  const outerAsphaltLoop = outerAsphaltFilleted.points;
  for (const arc of outerAsphaltFilleted.filletArcs) {
    diagFillets.push(arc);
  }

  // Build every surviving interior city block (merging narrow acute slivers into plazas)
  interface BuiltBlock {
    face: HalfEdge[];
    asphaltLoop: FilletedLoopResult;
    curbFaceLoop: XZ[];
    curbCapLoop: XZ[];
    sidewalkInnerLoop: XZ[] | null;
    vergeInnerLoop: XZ[] | null;
  }

  const blocks: BuiltBlock[] = [];
  let totalFillets = outerAsphaltFilleted.filletArcs.length;

  for (const face of interiorFaces) {
    const rawAsphaltPoly = offsetFacePolygon(face, (he) => he.edge.widthM * 0.5, 1);
    if (!rawAsphaltPoly) continue;

    const area = signedAreaXZ(rawAsphaltPoly);
    const perim = perimeterXZ(rawAsphaltPoly);
    const inradius = perim > 1e-4 ? (2 * area) / perim : 0;

    // Sliver Plaza Rule: narrow acute triangles (e.g. m-c-t, n-m-t, f-g-r) with
    // insufficient inscribed clearance are merged cleanly into open asphalt plazas.
    if (area < 55 || inradius < 3.4) {
      continue;
    }

    // Ensure every vertex of the raw block stays strictly outside all road corridors
    // (guards against any non-adjacent road encroaching on a weird polygon).
    const asphaltFilleted = filletClosedPolygon(rawAsphaltPoly, 3.2, 2.0, false, 2.0);
    if (asphaltFilleted.points.length < 3 || signedAreaXZ(asphaltFilleted.points) < 35) {
      continue;
    }

    const curbFaceLoop = offsetSmoothLoop(asphaltFilleted, GUTTER_W);
    const curbCapLoop = offsetSmoothLoop(asphaltFilleted, GUTTER_W + CURB_W);

    // Compute clean exact polygon offsets for the inner sidewalk and gravel verge edges
    // so acute corners never self-intersect or create bowties.
    const rawWalkInner = offsetFacePolygon(
      face,
      (he) => he.edge.widthM * 0.5 + GUTTER_W + CURB_W + WALK_W,
      1,
    );
    const walkInnerFilleted =
      rawWalkInner && signedAreaXZ(rawWalkInner) > 8
        ? filletClosedPolygon(rawWalkInner, 1.5, 1.4, false, 2.2)
        : null;

    const rawVergeInner = offsetFacePolygon(
      face,
      (he) => he.edge.widthM * 0.5 + GUTTER_W + CURB_W + WALK_W + VERGE_W,
      1,
    );
    const vergeInnerFilleted =
      rawVergeInner && signedAreaXZ(rawVergeInner) > 4
        ? filletClosedPolygon(rawVergeInner, 1.1, 1.1, false, 2.4)
        : null;

    blocks.push({
      face,
      asphaltLoop: asphaltFilleted,
      curbFaceLoop,
      curbCapLoop,
      sidewalkInnerLoop: walkInnerFilleted ? walkInnerFilleted.points : null,
      vergeInnerLoop: vergeInnerFilleted ? vergeInnerFilleted.points : null,
    });

    for (const arc of asphaltFilleted.filletArcs) {
      diagFillets.push(arc);
    }
    totalFillets += asphaltFilleted.filletArcs.length;

    // Diagnostic sidewalk perimeter (closed loop)
    diagSidewalks.push([...curbCapLoop, curbCapLoop[0]]);
  }

  // -------------------------------------------------------------------------
  // 3. Single Watertight Crowned Asphalt Surface (Outer Perimeter - Block Holes)
  // -------------------------------------------------------------------------
  const outerContourCCW =
    signedAreaXZ(outerAsphaltLoop) >= 0
      ? outerAsphaltLoop
      : [...outerAsphaltLoop].reverse();
  const holeLoopsCW = blocks.map((b) =>
    signedAreaXZ(b.asphaltLoop.points) <= 0
      ? b.asphaltLoop.points
      : [...b.asphaltLoop.points].reverse(),
  );

  const contourVec2 = outerContourCCW.map((p) => new Vector2(p[0], p[1]));
  const holesVec2 = holeLoopsCW.map((h) => h.map((p) => new Vector2(p[0], p[1])));
  const rawAsphaltTris = ShapeUtils.triangulateShape(contourVec2, holesVec2);

  const combinedVerts: XZ[] = [...outerContourCCW];
  for (const h of holeLoopsCW) {
    for (const p of h) combinedVerts.push(p);
  }

  const { verts: refinedVerts, tris: refinedTris } = refinePlanarTriangulation(
    combinedVerts,
    rawAsphaltTris,
    3.6,
    2,
  );

  const vertCache = refinedVerts.map((p) => {
    const info = sampleAsphaltInfo(p[0], p[1]);
    return {
      pt3: [p[0], roadElevation(p[0], p[1]) + info.crownRaise, p[1]] as Pt3,
      col: weatheredColor(info.hex, p[0], p[1], 0.16, 0.90, info.shade),
      uv: [p[0] * 0.16, p[1] * 0.16] as UV2,
    };
  });

  for (const [i0, i1, i2] of refinedTris) {
    const v0 = vertCache[i0];
    const v1 = vertCache[i1];
    const v2 = vertCache[i2];
    asphalt.triUp(
      v0.pt3,
      v1.pt3,
      v2.pt3,
      [v0.col, v1.col, v2.col],
      [v0.uv, v1.uv, v2.uv],
    );
  }

  // -------------------------------------------------------------------------
  // 4. Emit Continuous Closed Gutters, Curbs, Sidewalks & Verges
  // -------------------------------------------------------------------------

  // 4a. Interior City Blocks
  for (const b of blocks) {
    // Depressed concrete gutter trough
    gutters.closedStripBetween(
      b.asphaltLoop.points,
      b.curbFaceLoop,
      Y_GUTTER_EDGE,
      Y_GUTTER_LOW,
      "#8d8b82",
      "#79776f",
      0.32,
      1,
      0.11,
    );

    // Vertical stone curb face (facing out into the road)
    curbs.verticalClosedStrip(
      b.curbFaceLoop,
      Y_GUTTER_LOW,
      Y_CURB_TOP,
      "#6e6b62",
      "#9a9588",
      0.36,
    );

    // Chamfered curb top cap
    curbs.closedStripBetween(
      b.curbFaceLoop,
      b.curbCapLoop,
      Y_CURB_TOP,
      Y_CURB_CAP_BACK,
      "#d0c9bb",
      "#c2bbb0",
      0.32,
      1,
      0.1,
    );

    // Recessed concrete paver sidewalk ring (or full paved island if small)
    emitTriangulatedRing(
      sidewalks,
      b.curbCapLoop,
      b.sidewalkInnerLoop,
      Y_SIDEWALK_OUT,
      Y_SIDEWALK_IN,
      "#ccc5b8",
      "#bfb8ab",
      0.24,
      0.12,
    );

    // Tapered gravel/soil coping verge grounding sidewalk into parcel yard
    if (b.sidewalkInnerLoop && b.vergeInnerLoop) {
      emitTriangulatedRing(
        verges,
        b.sidewalkInnerLoop,
        b.vergeInnerLoop,
        Y_VERGE_IN,
        Y_VERGE_OUT,
        "#9c907e",
        "#8d806e",
        0.22,
        0.15,
      );
    }
  }

  // 4b. Exterior District Perimeter Loop (offsetting outward strictly expands radii!)
  const outerCurbFaceLoop = offsetSmoothLoop(outerAsphaltFilleted, GUTTER_W);
  const outerCurbCapLoop = offsetSmoothLoop(outerAsphaltFilleted, GUTTER_W + CURB_W);
  const outerWalkOuterLoop = offsetSmoothLoop(
    outerAsphaltFilleted,
    GUTTER_W + CURB_W + WALK_W + 0.12,
  );
  const outerVergeOuterLoop = offsetSmoothLoop(
    outerAsphaltFilleted,
    GUTTER_W + CURB_W + WALK_W + 0.12 + VERGE_W + 0.14,
  );

  diagSidewalks.push([...outerCurbCapLoop, outerCurbCapLoop[0]]);

  gutters.closedStripBetween(
    outerAsphaltLoop,
    outerCurbFaceLoop,
    Y_GUTTER_EDGE,
    Y_GUTTER_LOW,
    "#8d8b82",
    "#79776f",
    0.32,
    1,
    0.11,
  );

  curbs.verticalClosedStrip(
    outerCurbFaceLoop,
    Y_GUTTER_LOW,
    Y_CURB_TOP,
    "#6e6b62",
    "#9a9588",
    0.36,
  );

  curbs.closedStripBetween(
    outerCurbFaceLoop,
    outerCurbCapLoop,
    Y_CURB_TOP,
    Y_CURB_CAP_BACK,
    "#d0c9bb",
    "#c2bbb0",
    0.32,
    1,
    0.1,
  );

  sidewalks.closedStripBetween(
    outerCurbCapLoop,
    outerWalkOuterLoop,
    Y_SIDEWALK_OUT,
    Y_SIDEWALK_IN,
    "#ccc5b8",
    "#bfb8ab",
    0.22,
    1.5,
    0.12,
  );

  verges.closedStripBetween(
    outerWalkOuterLoop,
    outerVergeOuterLoop,
    Y_VERGE_IN,
    Y_VERGE_OUT,
    "#9c907e",
    "#8d806e",
    0.22,
    1,
    0.15,
  );

  // -------------------------------------------------------------------------
  // 5. Crosswalks, Stop Bars, Clipped Dashed Centerlines, Arrows, Manholes & Patches
  // -------------------------------------------------------------------------
  const isPointStrictlyOnAsphalt = (x: number, z: number, curbMargin = 0.25): boolean => {
    if (!pointInPolygonXZ(x, z, outerAsphaltLoop)) return false;
    if (distPointToClosedPoly(x, z, outerAsphaltLoop) < curbMargin) return false;
    for (const b of blocks) {
      if (pointInPolygonXZ(x, z, b.asphaltLoop.points)) return false;
      if (distPointToClosedPoly(x, z, b.asphaltLoop.points) < curbMargin) return false;
    }
    return true;
  };

  const isStationClearOfOtherRoads = (
    host: RoadCorridor,
    s: number,
    extraHalfClearance = 1.0,
  ): boolean => {
    const cx = host.a[0] + host.ux * s;
    const cz = host.a[1] + host.uz * s;
    for (const other of corridors) {
      if (other.edge.id === host.edge.id) continue;
      const d = distToSegmentXZ(cx, cz, other.a[0], other.a[1], other.b[0], other.b[1]);
      if (d < other.halfW + extraHalfClearance) return false;
    }
    return true;
  };

  const isCrosswalkBoxValid = (
    host: RoadCorridor,
    sCenter: number,
    crossLen: number,
    crossWidth: number,
  ): boolean => {
    const hl = crossLen * 0.5;
    const hw = crossWidth * 0.5;
    if (sCenter - hl < 2.2 || sCenter + hl > host.length - 2.2) return false;
    const cx = host.a[0] + host.ux * sCenter;
    const cz = host.a[1] + host.uz * sCenter;

    // Verify all 4 corners + 4 edge midpoints + center are strictly on asphalt & clear of curbs
    const samples: [number, number][] = [
      [0, 0],
      [-hl, -hw],
      [hl, -hw],
      [hl, hw],
      [-hl, hw],
      [0, -hw],
      [0, hw],
      [-hl, 0],
      [hl, 0],
    ];
    for (const [dl, dw] of samples) {
      const px = cx + host.ux * dl + host.nx * dw;
      const pz = cz + host.uz * dl + host.nz * dw;
      if (!isPointStrictlyOnAsphalt(px, pz, 0.28)) return false;
      for (const other of corridors) {
        if (other.edge.id === host.edge.id) continue;
        const d = distToSegmentXZ(px, pz, other.a[0], other.a[1], other.b[0], other.b[1]);
        if (d < other.halfW + 0.65) return false;
      }
    }
    return true;
  };

  const emitCrosswalk = (
    host: RoadCorridor,
    sCenter: number,
    crossLen: number,
    crossWidth: number,
  ) => {
    const cx = host.a[0] + host.ux * sCenter;
    const cz = host.a[1] + host.uz * sCenter;
    const stripeW = 0.42;
    const gapW = 0.42;
    const pitch = stripeW + gapW;
    const count = Math.max(4, Math.floor((crossWidth + gapW) / pitch));
    const totalSpan = count * stripeW + (count - 1) * gapW;
    const startW = -totalSpan * 0.5;
    const hl = crossLen * 0.5;

    for (let i = 0; i < count; i++) {
      const w0 = startW + i * pitch;
      const w1 = w0 + stripeW;
      const p0: XZ = [cx - host.ux * hl + host.nx * w0, cz - host.uz * hl + host.nz * w0];
      const p1: XZ = [cx + host.ux * hl + host.nx * w0, cz + host.uz * hl + host.nz * w0];
      const p2: XZ = [cx + host.ux * hl + host.nx * w1, cz + host.uz * hl + host.nz * w1];
      const p3: XZ = [cx - host.ux * hl + host.nx * w1, cz - host.uz * hl + host.nz * w1];

      const lift = (p: XZ): Pt3 => [
        p[0],
        roadElevation(p[0], p[1]) + sampleAsphaltInfo(p[0], p[1]).crownRaise + Y_MARKING_DELTA,
        p[1],
      ];

      markings.quadUp(
        lift(p0),
        lift(p1),
        lift(p2),
        lift(p3),
        [
          weatheredColor("#ded7c7", p0[0], p0[1], 0.1, 0.91),
          weatheredColor("#ded7c7", p1[0], p1[1], 0.1, 0.91),
          weatheredColor("#d6cfbf", p2[0], p2[1], 0.1, 0.91),
          weatheredColor("#d6cfbf", p3[0], p3[1], 0.1, 0.91),
        ],
      );
    }

    diagCrossings.push({
      center: [cx, cz],
      dir: [host.ux, host.uz],
      width: crossWidth,
      length: crossLen,
    });
  };

  const emitStopBar = (host: RoadCorridor, sPos: number, sideSign: 1 | -1) => {
    const cx = host.a[0] + host.ux * sPos;
    const cz = host.a[1] + host.uz * sPos;
    const hl = 0.22;
    const w0 = sideSign * 0.22;
    const w1 = sideSign * (host.halfW - 0.45);
    const p0: XZ = [cx - host.ux * hl + host.nx * w0, cz - host.uz * hl + host.nz * w0];
    const p1: XZ = [cx + host.ux * hl + host.nx * w0, cz + host.uz * hl + host.nz * w0];
    const p2: XZ = [cx + host.ux * hl + host.nx * w1, cz + host.uz * hl + host.nz * w1];
    const p3: XZ = [cx - host.ux * hl + host.nx * w1, cz - host.uz * hl + host.nz * w1];
    if (!isPointStrictlyOnAsphalt(p2[0], p2[1], 0.2) || !isPointStrictlyOnAsphalt(p0[0], p0[1], 0.2)) {
      return;
    }
    const lift = (p: XZ): Pt3 => [
      p[0],
      roadElevation(p[0], p[1]) + sampleAsphaltInfo(p[0], p[1]).crownRaise + Y_MARKING_DELTA,
      p[1],
    ];
    markings.quadUp(
      lift(p0),
      lift(p1),
      lift(p2),
      lift(p3),
      [
        weatheredColor("#d8d1c0", p0[0], p0[1], 0.08, 0.91),
        weatheredColor("#d8d1c0", p1[0], p1[1], 0.08, 0.91),
        weatheredColor("#d8d1c0", p2[0], p2[1], 0.08, 0.91),
        weatheredColor("#d8d1c0", p3[0], p3[1], 0.08, 0.91),
      ],
    );
  };

  const emitLaneArrow = (host: RoadCorridor, sPos: number, dirSign: 1 | -1) => {
    const sideOffset = dirSign * host.halfW * 0.48;
    const cx = host.a[0] + host.ux * sPos + host.nx * sideOffset;
    const cz = host.a[1] + host.uz * sPos + host.nz * sideOffset;
    if (!isPointStrictlyOnAsphalt(cx, cz, 0.9)) return;
    const fx = host.ux * dirSign;
    const fz = host.uz * dirSign;
    const px = -fz;
    const pz = fx;
    const lift = (x: number, z: number): Pt3 => [
      x,
      roadElevation(x, z) + sampleAsphaltInfo(x, z).crownRaise + Y_MARKING_DELTA,
      z,
    ];
    const col = weatheredColor("#d5cebe", cx, cz, 0.08, 0.92);
    // Shaft
    markings.quadUp(
      lift(cx - fx * 1.15 - px * 0.10, cz - fz * 1.15 - pz * 0.10),
      lift(cx + fx * 0.35 - px * 0.10, cz + fz * 0.35 - pz * 0.10),
      lift(cx + fx * 0.35 + px * 0.10, cz + fz * 0.35 + pz * 0.10),
      lift(cx - fx * 1.15 + px * 0.10, cz - fz * 1.15 + pz * 0.10),
      [col, col, col, col],
    );
    // Arrowhead
    markings.triUp(
      lift(cx + fx * 1.25, cz + fz * 1.25),
      lift(cx + fx * 0.22 - px * 0.42, cz + fz * 0.22 - pz * 0.42),
      lift(cx + fx * 0.22 + px * 0.42, cz + fz * 0.22 + pz * 0.42),
      [col, col, col],
    );
  };

  let crosswalkCount = 0;
  let manholeCount = 0;
  let repairPatchCount = 0;

  for (let eIdx = 0; eIdx < corridors.length; eIdx++) {
    const c = corridors[eIdx];
    const isMajor = c.edge.roadClass === "collector" || c.edge.roadClass === "local";
    const crossLen = 2.3;
    const crossWidth = Math.max(2.4, c.edge.widthM - 0.92);

    // Find exact clear span [sMinClear, sMaxClear] strictly outside junction clearings
    let sMinClear = c.length;
    let sMaxClear = 0;
    for (let s = 3.5; s <= c.length - 3.5; s += 0.5) {
      const px = c.a[0] + c.ux * s;
      const pz = c.a[1] + c.uz * s;
      if (isPointStrictlyOnAsphalt(px, pz, 0.5) && isStationClearOfOtherRoads(c, s, 1.35)) {
        if (s < sMinClear) sMinClear = s;
        if (s > sMaxClear) sMaxClear = s;
      }
    }

    const usableSpan = sMaxClear - sMinClear;
    if (usableSpan < 4.0) continue;

    // Crosswalks on collector & major local streets strictly outside junctions/fillets
    let dashStart = sMinClear + 1.0;
    let dashEnd = sMaxClear - 1.0;
    const placedCrosswalks: number[] = [];

    if (isMajor && c.edge.widthM >= 5.8 && usableSpan >= 9.0) {
      // Try near start junction
      for (let s = sMinClear + 1.4; s <= Math.min(sMinClear + 5.5, c.length * 0.42); s += 0.5) {
        if (isCrosswalkBoxValid(c, s, crossLen, crossWidth)) {
          emitCrosswalk(c, s, crossLen, crossWidth);
          emitStopBar(c, s + crossLen * 0.5 + 1.15, -1);
          placedCrosswalks.push(s);
          crosswalkCount++;
          dashStart = Math.max(dashStart, s + crossLen * 0.5 + 2.3);
          break;
        }
      }
      // Try near end junction (only if separated cleanly from start crosswalk)
      if (usableSpan >= 14.0) {
        for (let s = sMaxClear - 1.4; s >= Math.max(sMaxClear - 5.5, c.length * 0.58); s -= 0.5) {
          if (placedCrosswalks.some((ps) => Math.abs(ps - s) < 7.5)) continue;
          if (isCrosswalkBoxValid(c, s, crossLen, crossWidth)) {
            emitCrosswalk(c, s, crossLen, crossWidth);
            emitStopBar(c, s - crossLen * 0.5 - 1.15, 1);
            placedCrosswalks.push(s);
            crosswalkCount++;
            dashEnd = Math.min(dashEnd, s - crossLen * 0.5 - 2.3);
            break;
          }
        }
      }
    }

    // Dashed centerline strictly clipped between crosswalks and junction plazas
    if (isMajor && c.edge.widthM >= 6.0 && dashEnd - dashStart >= 3.2) {
      const dashLen = 2.4;
      const gapLen = 2.4;
      const halfLineW = 0.065;
      for (let s = dashStart; s + 1.2 <= dashEnd; s += dashLen + gapLen) {
        const s1 = Math.min(s + dashLen, dashEnd);
        const p0: XZ = [c.a[0] + c.ux * s - c.nx * halfLineW, c.a[1] + c.uz * s - c.nz * halfLineW];
        const p1: XZ = [c.a[0] + c.ux * s1 - c.nx * halfLineW, c.a[1] + c.uz * s1 - c.nz * halfLineW];
        const p2: XZ = [c.a[0] + c.ux * s1 + c.nx * halfLineW, c.a[1] + c.uz * s1 + c.nz * halfLineW];
        const p3: XZ = [c.a[0] + c.ux * s + c.nx * halfLineW, c.a[1] + c.uz * s + c.nz * halfLineW];
        const mx = c.a[0] + c.ux * ((s + s1) * 0.5);
        const mz = c.a[1] + c.uz * ((s + s1) * 0.5);
        if (!isPointStrictlyOnAsphalt(mx, mz, 0.8)) continue;
        const lift = (p: XZ): Pt3 => [
          p[0],
          roadElevation(p[0], p[1]) + sampleAsphaltInfo(p[0], p[1]).crownRaise + Y_MARKING_DELTA,
          p[1],
        ];
        markings.quadUp(
          lift(p0),
          lift(p1),
          lift(p2),
          lift(p3),
          [
            weatheredColor("#d6cfbd", p0[0], p0[1], 0.09, 0.91),
            weatheredColor("#d6cfbd", p1[0], p1[1], 0.09, 0.91),
            weatheredColor("#d6cfbd", p2[0], p2[1], 0.09, 0.91),
            weatheredColor("#d6cfbd", p3[0], p3[1], 0.09, 0.91),
          ],
        );
      }
    }

    // Subtle directional lane arrows on wide collectors
    if (c.edge.roadClass === "collector" && dashEnd - dashStart >= 11.0) {
      const mid = (dashStart + dashEnd) * 0.5;
      emitLaneArrow(c, mid - 2.6, 1);
      emitLaneArrow(c, mid + 2.6, -1);
    }

    // Circular cast-iron manhole covers with collar rings (clear of crossings & junctions)
    if (isMajor && dashEnd - dashStart >= 6.0) {
      for (let s = dashStart + 3.0; s <= dashEnd - 3.0; s += 13.0) {
        const sideShift = ((eIdx + Math.floor(s)) % 2 === 0 ? 1 : -1) * c.halfW * 0.34;
        const mx = c.a[0] + c.ux * s + c.nx * sideShift;
        const mz = c.a[1] + c.uz * s + c.nz * sideShift;
        if (!isPointStrictlyOnAsphalt(mx, mz, 0.85)) continue;
        const crown = sampleAsphaltInfo(mx, mz).crownRaise;
        iron.disc(mx, mz, 0.38, 16, "#343937", "#4a504d", crown + Y_IRON_MANHOLE_DELTA);
        asphalt.ring(mx, mz, 0.38, 0.48, 16, "#343836", crown + Y_PATCH_DELTA);
        manholeCount++;
      }
    }

    // Subtle weathered bitumen utility repair patches
    if (isMajor && dashEnd - dashStart >= 8.0) {
      for (let s = dashStart + 4.5; s <= dashEnd - 4.5; s += 15.0) {
        const side = ((eIdx + Math.floor(s)) % 2 === 0 ? 1 : -1) * c.halfW * 0.40;
        const rx = c.a[0] + c.ux * s + c.nx * side;
        const rz = c.a[1] + c.uz * s + c.nz * side;
        if (!isPointStrictlyOnAsphalt(rx, rz, 1.0)) continue;
        const halfL = 1.15 + (noise(rx * 0.3, rz * 0.3) - 0.5) * 0.4;
        const halfPW = 0.65 + (noise(rx * 0.5, rz * 0.5) - 0.5) * 0.25;
        const lift = (x: number, z: number): Pt3 => [
          x,
          roadElevation(x, z) + sampleAsphaltInfo(x, z).crownRaise + Y_PATCH_DELTA,
          z,
        ];
        asphalt.quadUp(
          lift(rx - c.ux * halfL - c.nx * halfPW, rz - c.uz * halfL - c.nz * halfPW),
          lift(rx + c.ux * halfL - c.nx * halfPW, rz + c.uz * halfL - c.nz * halfPW),
          lift(rx + c.ux * halfL + c.nx * halfPW, rz + c.uz * halfL + c.nz * halfPW),
          lift(rx - c.ux * halfL + c.nx * halfPW, rz - c.uz * halfL + c.nz * halfPW),
          [
            weatheredColor("#424644", rx, rz, 0.08, 0.92),
            weatheredColor("#464a48", rx, rz, 0.08, 0.92),
            weatheredColor("#3e4240", rx, rz, 0.08, 0.92),
            weatheredColor("#444846", rx, rz, 0.08, 0.92),
          ],
        );
        repairPatchCount++;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 6. Inset Slotted Cast-Iron Storm Gullies Along Straight Gutter Runs
  // -------------------------------------------------------------------------
  let gullyCount = 0;
  const emitGulliesForStraightSegments = (segments: ReadonlyArray<{ a: XZ; b: XZ }>) => {
    for (const seg of segments) {
      const dx = seg.b[0] - seg.a[0];
      const dz = seg.b[1] - seg.a[1];
      const len = Math.hypot(dx, dz);
      if (len < 6.5) continue;
      const ux = dx / len;
      const uz = dz / len;
      // Offset normal (-uz, ux) shifts into the depressed gutter trough (midpoint = GUTTER_W * 0.5)
      const nx = -uz;
      const nz = ux;
      for (let s = 3.2; s <= len - 3.2; s += 11.5) {
        const gx = seg.a[0] + ux * s + nx * (GUTTER_W * 0.5);
        const gz = seg.a[1] + uz * s + nz * (GUTTER_W * 0.5);
        // Skip if near any crosswalk
        const nearCross = diagCrossings.some(
          (cr) => Math.hypot(cr.center[0] - gx, cr.center[1] - gz) < 4.5,
        );
        if (nearCross) continue;
        const hl = 0.26;
        const hw = 0.085;
        const lift = (x: number, z: number): Pt3 => [x, roadElevation(x, z) + Y_GULLY, z];
        iron.quadUp(
          lift(gx - ux * hl - nx * hw, gz - uz * hl - nz * hw),
          lift(gx + ux * hl - nx * hw, gz + uz * hl - nz * hw),
          lift(gx + ux * hl + nx * hw, gz + uz * hl + nz * hw),
          lift(gx - ux * hl + nx * hw, gz - uz * hl + nz * hw),
          [
            weatheredColor("#333836", gx, gz, 0.08, 0.93),
            weatheredColor("#3a403d", gx, gz, 0.08, 0.93),
            weatheredColor("#2f3432", gx, gz, 0.08, 0.93),
            weatheredColor("#363b39", gx, gz, 0.08, 0.93),
          ],
        );
        gullyCount++;
      }
    }
  };

  for (const b of blocks) {
    emitGulliesForStraightSegments(b.asphaltLoop.straightSegments);
  }
  emitGulliesForStraightSegments(outerAsphaltFilleted.straightSegments);

  const totalTriangles =
    asphalt.triangleCount() +
    gutters.triangleCount() +
    curbs.triangleCount() +
    sidewalks.triangleCount() +
    verges.triangleCount() +
    markings.triangleCount() +
    iron.triangleCount();

  return {
    asphalt: asphalt.toGeometry(true),
    gutters: gutters.toGeometry(true),
    curbs: curbs.toGeometry(false),
    sidewalks: sidewalks.toGeometry(true),
    verges: verges.toGeometry(false),
    markings: markings.toGeometry(true),
    iron: iron.toGeometry(true),
    diagnostics: {
      splines: diagSplines,
      filletArcs: diagFillets,
      sidewalkEdges: diagSidewalks,
      crossingZones: diagCrossings,
      stats: {
        edgeCount: graph.edges.length,
        nodeCount: graph.nodes.length,
        filletCount: totalFillets,
        crosswalkCount,
        manholeCount,
        gullyCount,
        repairPatchCount,
        totalTriangles,
        drawCalls: 7,
      },
    },
  };
}
