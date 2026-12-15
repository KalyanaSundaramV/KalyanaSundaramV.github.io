import {
  BufferGeometry, EdgesGeometry, Float32BufferAttribute, ShapeUtils, Vector2,
} from "three";
import type { FractureCell, LocalPoint, PartFractureState, Vec3 } from "./types";
import { getChipProfile, isBrittleMaterial } from "./chips";
import { clamp, hash, vecLocal } from "./math";

type GeometryBuffers = { position: number[]; uv: number[]; colors: number[] };
const newBuffers = (): GeometryBuffers => ({ position: [], uv: [], colors: [] });
type Axes = PartFractureState["axes"];
type Tint = [number, number, number];
const uvPoint = (uv: LocalPoint): LocalPoint => [uv[0] * 1.7, uv[1] * 1.7];

function orientedTriangle(
  buffer: GeometryBuffers,
  pts: [Vec3, Vec3, Vec3], tex: [LocalPoint, LocalPoint, LocalPoint],
  target: Vec3, color: Tint,
) {
  const [a, b, c] = pts;
  const ab0 = b[0] - a[0], ab1 = b[1] - a[1], ab2 = b[2] - a[2];
  const ac0 = c[0] - a[0], ac1 = c[1] - a[1], ac2 = c[2] - a[2];
  const nx = ab1 * ac2 - ab2 * ac1;
  const ny = ab2 * ac0 - ab0 * ac2;
  const nz = ab0 * ac1 - ab1 * ac0;
  if (nx * nx + ny * ny + nz * nz < 1e-20) return; // no degenerate/bad-normal triangles
  const reverse = nx * target[0] + ny * target[1] + nz * target[2] < 0;
  const i0 = 0, i1 = reverse ? 2 : 1, i2 = reverse ? 1 : 2;
  const p0 = pts[i0], p1 = pts[i1], p2 = pts[i2];
  const t0 = tex[i0], t1 = tex[i1], t2 = tex[i2];
  buffer.position.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
  buffer.uv.push(t0[0], t0[1], t1[0], t1[1], t2[0], t2[1]);
  buffer.colors.push(color[0], color[1], color[2], color[0], color[1], color[2], color[0], color[1], color[2]);
}

/**
 * Fast star-shaped fan triangulation for intact cells with no cutout hole.
 * Validates every fan triangle has positive 2D winding around `center` and
 * falls back to earcut only when concave or when a cutout hole is present.
 * Eliminates >90% of ShapeUtils.triangulateShape + Vector2 allocations during collapse.
 */
function planarFace(
  buffer: GeometryBuffers, outer: readonly LocalPoint[],
  hole: readonly LocalPoint[] | null, depth: number, normalSign: number,
  axes: Axes, color: Tint, center?: LocalPoint,
) {
  const target = vecLocal(0, 0, normalSign, axes);
  if (!hole && center && outer.length >= 3) {
    let starValid = true;
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i], b = outer[(i + 1) % outer.length];
      const cross2 = (a[0] - center[0]) * (b[1] - center[1]) -
        (a[1] - center[1]) * (b[0] - center[0]);
      if (cross2 <= 1e-9) { starValid = false; break; }
    }
    if (starValid) {
      const cPos = vecLocal(center[0], center[1], depth, axes);
      const cUv = uvPoint(center);
      for (let i = 0; i < outer.length; i++) {
        const a = outer[i], b = outer[(i + 1) % outer.length];
        orientedTriangle(
          buffer,
          [cPos, vecLocal(a[0], a[1], depth, axes), vecLocal(b[0], b[1], depth, axes)],
          [cUv, uvPoint(a), uvPoint(b)],
          target,
          color,
        );
      }
      return;
    }
  }
  const paths = [outer, ...(hole ? [hole] : [])];
  const vertices = paths.flat();
  const triangles = ShapeUtils.triangulateShape(
    outer.map(([x, y]) => new Vector2(x, y)),
    hole ? [hole.map(([x, y]) => new Vector2(x, y))] : [],
  );
  for (const [ia, ib, ic] of triangles) {
    const uv: [LocalPoint, LocalPoint, LocalPoint] =
      [vertices[ia], vertices[ib], vertices[ic]];
    orientedTriangle(buffer,
      [
        vecLocal(uv[0][0], uv[0][1], depth, axes),
        vecLocal(uv[1][0], uv[1][1], depth, axes),
        vecLocal(uv[2][0], uv[2][1], depth, axes),
      ],
      [uvPoint(uv[0]), uvPoint(uv[1]), uvPoint(uv[2])], target, color);
  }
}

/** The jagged cavity is an angular flat-bottomed cleavage cut, not a sunken triangle fan. */
function cavityWalls(buffer: GeometryBuffers, contour: readonly LocalPoint[],
  frontDepth: number, bottomDepth: number, axes: Axes, id: string) {
  let distance = 0;
  for (let i = 0; i < contour.length; i++) {
    const p = contour[i], q = contour[(i + 1) % contour.length];
    const sideLength = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const target = vecLocal(p[1] - q[1], q[0] - p[0], 0, axes);
    const a = vecLocal(p[0], p[1], frontDepth, axes);
    const b = vecLocal(q[0], q[1], frontDepth, axes);
    const c = vecLocal(q[0], q[1], bottomDepth, axes);
    const d = vecLocal(p[0], p[1], bottomDepth, axes);
    const tint = 0.76 + hash(`${id}:fracture:${i}`) * 0.22;
    const core: Tint = [tint, tint * 0.96, tint * 0.92];
    const pUV: LocalPoint = [distance * 2, frontDepth * 1.7];
    const qUV: LocalPoint = [(distance + sideLength) * 2, frontDepth * 1.7];
    const rUV: LocalPoint = [(distance + sideLength) * 2, bottomDepth * 1.7];
    const sUV: LocalPoint = [distance * 2, bottomDepth * 1.7];
    orientedTriangle(buffer, [a, b, c], [pUV, qUV, rUV], target, core);
    orientedTriangle(buffer, [a, c, d], [pUV, rUV, sUV], target, core);
    distance += sideLength;
  }
}
const sides: { delta: [number, number]; edge: number }[] = [
  { delta: [0, -1], edge: 0 }, { delta: [1, 0], edge: 2 },
  { delta: [0, 1], edge: 4 }, { delta: [-1, 0], edge: 6 },
];
function cellAt(state: PartFractureState, row: number, column: number): FractureCell | undefined {
  if (row < 0 || row >= state.rows || column < 0 || column >= state.columns) return undefined;
  return state.cells[row * state.columns + column];
}
/** Complete local surviving mesh, with explicit material groups and outward winding.
 * Shared lattice seams are *never* double-sided, so there are no overlapping faces.
 * Intact cells use fast star triangulation; only chipped cells invoke earcut with holes.
 */
export function buildSurvivingGeometry(state: PartFractureState): BufferGeometry {
  const exterior = newBuffers(), interior = newBuffers();
  const thickness = state.part.scale[state.axes.thickness];
  const halfT = thickness * 0.5;
  for (const cell of state.cells) {
    if (cell.stage === "removed") continue;
    const chip = getChipProfile(cell);
    const wear = clamp(cell.damage, 0, 1);
    const grain = 0.96 + 0.06 * hash(`${cell.id}:surface`);
    const outerTint: Tint = [
      grain * (1 - wear * 0.06),
      grain * (1 - wear * 0.08),
      grain * (1 - wear * 0.09),
    ];
    for (const side of [-1, 1] as const) {
      const struck = Boolean(chip && side === cell.dentSide);
      const contour = chip && (struck || chip.through) ? chip.contour : null;
      planarFace(exterior, cell.polygon, contour, side * halfT,
        side, state.axes, outerTint, contour ? undefined : cell.center);
      if (chip && struck) {
        const front = side * halfT;
        const floor = front - side * chip.depth;
        cavityWalls(interior, chip.contour, front, floor, state.axes, cell.id);
        if (!chip.through) {
          const shade = 0.80 + 0.14 * hash(`${cell.id}:floor`);
          const color: Tint = [shade, shade * 0.95, shade * 0.88];
          planarFace(interior, chip.contour, null, floor, side, state.axes, color, cell.scar?.center);
        }
      }
    }
    // A cell side is visible only on the exterior perimeter or next to an
    // actually removed neighbouring cell. No coplanar internal wall planes.
    for (const { delta, edge } of sides) {
      const neighbor = cellAt(state, cell.row + delta[1], cell.column + delta[0]);
      if (neighbor && neighbor.stage !== "removed") continue;
      const cut = Boolean(neighbor);
      const sink = cut ? interior : exterior;
      for (let t = 0; t < 2; t++) {
        const p = cell.polygon[edge + t], q = cell.polygon[(edge + t + 1) % cell.polygon.length];
        const target = vecLocal(q[1] - p[1], p[0] - q[0], 0, state.axes);
        const a = vecLocal(p[0], p[1], halfT, state.axes);
        const b = vecLocal(q[0], q[1], halfT, state.axes);
        const c = vecLocal(q[0], q[1], -halfT, state.axes);
        const d = vecLocal(p[0], p[1], -halfT, state.axes);
        const segLen = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const localUV: [LocalPoint, LocalPoint, LocalPoint, LocalPoint] = [
          [0, thickness], [segLen, thickness],
          [segLen, 0], [0, 0],
        ];
        const strength = cut ? 0.78 + hash(`${cell.id}:edge:${edge}:${t}`) * 0.19 : grain;
        const color: Tint = [strength, strength * (cut ? 0.96 : 1),
          strength * (cut ? 0.92 : 1)];
        orientedTriangle(sink, [a, b, c], [localUV[0], localUV[1], localUV[2]], target, color);
        orientedTriangle(sink, [a, c, d], [localUV[0], localUV[2], localUV[3]], target, color);
      }
    }
  }
  const geometry = new BufferGeometry();
  const extLen = exterior.position.length;
  const intLen = interior.position.length;
  const totalPos = new Float32Array(extLen + intLen);
  totalPos.set(exterior.position, 0);
  totalPos.set(interior.position, extLen);

  const extUvLen = exterior.uv.length;
  const totalUv = new Float32Array(extUvLen + interior.uv.length);
  totalUv.set(exterior.uv, 0);
  totalUv.set(interior.uv, extUvLen);

  const extColLen = exterior.colors.length;
  const totalCol = new Float32Array(extColLen + interior.colors.length);
  totalCol.set(exterior.colors, 0);
  totalCol.set(interior.colors, extColLen);

  geometry.setAttribute("position", new Float32BufferAttribute(totalPos, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(totalUv, 2));
  geometry.setAttribute("color", new Float32BufferAttribute(totalCol, 3));
  geometry.addGroup(0, extLen / 3, 0);
  geometry.addGroup(extLen / 3, intLen / 3, 1);
  if (totalPos.length) {
    // Non-indexed flat normals avoid smoothed inverted diagonals/dark wedges.
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  return geometry;
}

/** Geometrically exact-to-mesh selection edges, never original undamaged bounds. */
export function buildSurvivingOutlineGeometry(state: PartFractureState): EdgesGeometry {
  const surface = buildSurvivingGeometry(state);
  const edges = new EdgesGeometry(surface, 37);
  surface.dispose();
  return edges;
}

/**
 * Generates crisp angular fracture cracks radiating from damaged spalls AND
 * from breach boundaries next to removed cells (stepped mortar lines on brick,
 * jagged stress fractures on concrete/stone, spiderweb cracks on glass).
 */
export function buildCrackGeometry(state: PartFractureState): BufferGeometry {
  const points: number[] = [];
  const thickness = state.part.scale[state.axes.thickness];
  const material = state.part.material;
  const brittle = isBrittleMaterial(material);

  for (const cell of state.cells) {
    if (cell.stage === "removed") continue;
    // Check if this surviving cell borders a removed breach cell.
    let breachEdge = -1;
    for (const { delta, edge } of sides) {
      const neighbor = cellAt(state, cell.row + delta[1], cell.column + delta[0]);
      if (neighbor && neighbor.stage === "removed") { breachEdge = edge; break; }
    }
    if (cell.damage < 0.14 && breachEdge < 0) continue;

    const chip = getChipProfile(cell);
    const face = cell.dentSide;
    const normalDepth = face * (thickness / 2 + 0.004);

    if (chip && cell.scar) {
      const center = cell.scar.center;
      const segmentCount = material === "steel" ? 2 : material === "glass" ? 4 : 3;
      for (let i = 0; i < segmentCount; i++) {
        const k = (i * 2 + Math.floor(hash(`${cell.id}:crack`) * chip.contour.length)) % chip.contour.length;
        const p = chip.contour[k];
        const q = cell.polygon[(2 * i + 1) % cell.polygon.length];
        const start: LocalPoint = [
          p[0] + (p[0] - center[0]) * 0.02,
          p[1] + (p[1] - center[1]) * 0.02,
        ];
        const jitter = (hash(`${cell.id}:crack-mid:${i}`) - 0.5) * 0.06;
        // Brick cracks step subtly along horizontal/vertical mortar courses
        const mid: LocalPoint = material === "brick"
          ? [start[0] * 0.52 + q[0] * 0.48, start[1] + (q[1] - start[1]) * 0.22]
          : [start[0] * 0.58 + q[0] * 0.42 + jitter, start[1] * 0.58 + q[1] * 0.42 - jitter];
        const end: LocalPoint = [
          start[0] * 0.22 + q[0] * 0.78,
          start[1] * 0.22 + q[1] * 0.78,
        ];
        points.push(
          ...vecLocal(start[0], start[1], normalDepth, state.axes),
          ...vecLocal(mid[0], mid[1], normalDepth, state.axes),
          ...vecLocal(mid[0], mid[1], normalDepth, state.axes),
          ...vecLocal(end[0], end[1], normalDepth, state.axes),
        );
      }
    } else if (breachEdge >= 0 && (brittle || material === "glass")) {
      // Hairline fracture propagating into surviving masonry/glass next to an open breach.
      const rim = cell.polygon[(breachEdge + 1) % cell.polygon.length];
      const target = cell.polygon[(breachEdge + 5) % cell.polygon.length];
      const mid: LocalPoint = [
        rim[0] * 0.56 + cell.center[0] * 0.44,
        rim[1] * 0.56 + cell.center[1] * 0.44,
      ];
      const end: LocalPoint = [
        cell.center[0] * 0.65 + target[0] * 0.35,
        cell.center[1] * 0.65 + target[1] * 0.35,
      ];
      for (const s of [-1, 1] as const) {
        const z = s * (thickness / 2 + 0.004);
        points.push(
          ...vecLocal(rim[0], rim[1], z, state.axes),
          ...vecLocal(mid[0], mid[1], z, state.axes),
          ...vecLocal(mid[0], mid[1], z, state.axes),
          ...vecLocal(end[0], end[1], z, state.axes),
        );
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  return geometry;
}

/**
 * The live fixed-body collider is either the original cuboid or exactly the
 * triangles of the *surviving* rendered surface. A full-part trimesh is used
 * after the first visible cut because a cell can be perforated before it is
 * marked "removed"; greedy whole-cell boxes would fill that opening.
 *
 * Both variants consume one collider, regardless of graphics budget. Never
 * discard smaller surviving islands merely to meet a rectangle count cap.
 * Trimeshes must be attached to fixed bodies only (see FracturePartMesh).
 */
export type FractureColliderShape =
  | { kind: "cuboid"; center: Vec3; halfExtents: Vec3 }
  | { kind: "trimesh"; vertices: Float32Array; indices: Uint32Array };

export function buildFractureCollider(
  state: PartFractureState, surface: BufferGeometry, maxColliders: number,
): FractureColliderShape | null {
  if (!Number.isFinite(maxColliders) || maxColliders < 1) {
    throw new Error("Fracture collision requires a budget of at least one collider");
  }
  if (state.survivingVolume <= 1e-8) return null;
  if (state.cells.every((cell) => cell.stage === "intact")) {
    return {
      kind: "cuboid", center: [0, 0, 0],
      halfExtents: state.part.scale.map((size) => size * 0.5) as Vec3,
    };
  }

  const position = surface.getAttribute("position");
  if (!position || position.itemSize !== 3 || position.count === 0 ||
      position.count % 3 !== 0) {
    throw new Error(`Invalid surviving collision surface for ${state.part.id}`);
  }
  const srcArray = position.array as Float32Array;
  const vertices = srcArray instanceof Float32Array
    ? new Float32Array(srcArray)
    : new Float32Array(position.count * 3);
  if (!(srcArray instanceof Float32Array)) {
    for (let i = 0; i < position.count; i++) {
      vertices[i * 3] = position.getX(i);
      vertices[i * 3 + 1] = position.getY(i);
      vertices[i * 3 + 2] = position.getZ(i);
    }
  }
  const indices = new Uint32Array(position.count);
  for (let i = 0; i < indices.length; i++) indices[i] = i;
  return { kind: "trimesh", vertices, indices };
}

export interface LocalColliderBox { center: Vec3; halfExtents: Vec3; cellCount: number; }

/**
 * Legacy rectangular approximation, retained for existing geometry tests.
 * This does NOT describe chipped cells or reliably preserve all small regions
 * under a cap. Live physics uses buildFractureCollider instead.
 */
export function buildColliderBoxes(
  state: PartFractureState, limit: number,
): LocalColliderBox[] {
  const claimed = new Set<number>();
  const regions: { x: number; y: number; width: number; height: number }[] = [];
  const alive = (r: number, c: number) => {
    if (r >= state.rows || c >= state.columns) return false;
    const id = r * state.columns + c;
    return !claimed.has(id) && state.cells[id].stage !== "removed";
  };
  for (let row = 0; row < state.rows; row++)
    for (let column = 0; column < state.columns; column++) {
      if (!alive(row, column)) continue;
      let width = 0;
      while (alive(row, column + width)) width++;
      let height = 1;
      while (row + height < state.rows) {
        let complete = true;
        for (let col = column; col < column + width; col++)
          if (!alive(row + height, col)) { complete = false; break; }
        if (!complete) break;
        height++;
      }
      for (let r = row; r < row + height; r++)
        for (let c = column; c < column + width; c++)
          claimed.add(r * state.columns + c);
      regions.push({ x: column, y: row, width, height });
    }
  regions.sort((a, b) => b.width * b.height - a.width * a.height);
  const dU = state.part.scale[state.axes.u] / state.columns;
  const dV = state.part.scale[state.axes.v] / state.rows;
  return regions.slice(0, Math.max(0, Math.floor(limit))).map((region) => {
    const center = vecLocal(
      -state.part.scale[state.axes.u] / 2 + (region.x + region.width / 2) * dU,
      -state.part.scale[state.axes.v] / 2 + (region.y + region.height / 2) * dV,
      0, state.axes);
    const halfExtents = vecLocal(
      region.width * dU * 0.5,
      region.height * dV * 0.5,
      state.part.scale[state.axes.thickness] * 0.5, state.axes);
    return {
      center, halfExtents, cellCount: region.width * region.height,
    };
  });
}
