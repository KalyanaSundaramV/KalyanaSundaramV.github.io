import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import type { ScenePreset } from "@/lib/destruction";
import { sharedModularAssetRegistry, type ModularAssetRegistry } from "@/industrial/m3/assets/modularRegistry";

export type HorizonBuildingFootprint =
  | "l-shape"
  | "u-shape"
  | "stepped"
  | "gable-wing"
  | "tower-setback"
  | "twin-wing"
  | "asymmetric-crown"
  | "courtyard"
  | "rotunda"
  | "gambrel-silo"
  | "pavilion"
  | "terraced";

export type HorizonRoofProfile =
  | "gabled"
  | "hipped"
  | "flat-parapet"
  | "asymmetric-shed"
  | "asymmetric-crown"
  | "stepped-crown"
  | "civic-pediment"
  | "mansard"
  | "domed"
  | "gambrel"
  | "tiered-eaves"
  | "clock-spire";

export type HorizonPartKind = "box" | "gable" | "hip" | "shed" | "cylinder" | "dome";
export type HorizonPartRole = "wall" | "roof" | "trim" | "glazing" | "accent";

export interface HorizonGeometryPart {
  readonly kind: HorizonPartKind;
  readonly role: HorizonPartRole;
  /** Center offset in unit archetype space (X: -0.5..0.5, Y: 0..1.5, Z: -0.5..0.5). */
  readonly offset: readonly [number, number, number];
  /** Part dimensions [width, height, depth] in unit archetype space. */
  readonly size: readonly [number, number, number];
  /** Optional local yaw rotation in radians. */
  readonly yaw?: number;
}

export interface HorizonLodRetention {
  readonly preservesSilhouetteAtFarLod: true;
  readonly preservesRoofProfile: true;
  readonly preservesFacadeTexture: true;
}

export interface HorizonBuildingArchetypeSpec {
  readonly id: string;
  readonly label: string;
  readonly environments: readonly Exclude<ScenePreset["id"], "industrial">[];
  readonly footprint: HorizonBuildingFootprint;
  readonly roofProfile: HorizonRoofProfile;
  readonly parts: readonly HorizonGeometryPart[];
  /**
   * Optional link into `ModularAssetRegistry` for future Unity `.glb` mesh swaps.
   * When a real `.glb` asset URL is registered for this ID, environment upgrades
   * can resolve the imported mesh directly while falling back cleanly to `parts`.
   */
  readonly modularAssetId?: string;
  readonly lodRetention: HorizonLodRetention;
}

export interface CompiledHorizonArchetype {
  readonly spec: HorizonBuildingArchetypeSpec;
  readonly wallGeometry: BufferGeometry;
  readonly roofGeometry: BufferGeometry;
  readonly trimGeometry: BufferGeometry | null;
  readonly glazingGeometry: BufferGeometry | null;
  readonly accentGeometry: BufferGeometry | null;
}

/**
 * Builds a triangular prism gable roof geometry centered at origin with width=1, height=1, depth=1.
 * Ridge runs along the X axis (`±0.5`), gable triangles face `±X`, sloped eaves face `±Z`.
 */
function createGablePrismGeometry(): BufferGeometry {
  const hw = 0.5;
  const hh = 0.5;
  const hd = 0.5;

  const verts: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
  ) => {
    verts.push(...a, ...b, ...c);
    uvs.push(...ua, ...ub, ...uc);
  };

  const rL: [number, number, number] = [-hw, hh, 0];
  const rR: [number, number, number] = [hw, hh, 0];
  const fl: [number, number, number] = [-hw, -hh, hd];
  const fr: [number, number, number] = [hw, -hh, hd];
  const bl: [number, number, number] = [-hw, -hh, -hd];
  const br: [number, number, number] = [hw, -hh, -hd];

  pushTri(fl, fr, rR, [0, 0], [1, 0], [1, 1]);
  pushTri(fl, rR, rL, [0, 0], [1, 1], [0, 1]);
  pushTri(br, bl, rL, [0, 0], [1, 0], [1, 1]);
  pushTri(br, rL, rR, [0, 0], [1, 1], [0, 1]);
  pushTri(bl, fl, rL, [0, 0], [1, 0], [0.5, 1]);
  pushTri(fr, br, rR, [0, 0], [1, 0], [0.5, 1]);
  pushTri(bl, br, fr, [0, 0], [1, 0], [1, 1]);
  pushTri(bl, fr, fl, [0, 0], [1, 1], [0, 1]);

  const geom = new BufferGeometry();
  geom.setAttribute("position", new Float32BufferAttribute(verts, 3));
  geom.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds an asymmetric mono-pitch / shed roof prism centered at origin (high edge at -Z, low edge at +Z).
 */
function createShedRoofGeometry(): BufferGeometry {
  const hw = 0.5;
  const hh = 0.5;
  const hd = 0.5;

  const verts: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
  ) => {
    verts.push(...a, ...b, ...c);
    uvs.push(...ua, ...ub, ...uc);
  };

  const bTL: [number, number, number] = [-hw, hh, -hd];
  const bTR: [number, number, number] = [hw, hh, -hd];
  const bBL: [number, number, number] = [-hw, -hh, -hd];
  const bBR: [number, number, number] = [hw, -hh, -hd];
  const fBL: [number, number, number] = [-hw, -hh, hd];
  const fBR: [number, number, number] = [hw, -hh, hd];

  pushTri(fBL, fBR, bTR, [0, 0], [1, 0], [1, 1]);
  pushTri(fBL, bTR, bTL, [0, 0], [1, 1], [0, 1]);
  pushTri(bBR, bBL, bTL, [0, 0], [1, 0], [1, 1]);
  pushTri(bBR, bTL, bTR, [0, 0], [1, 1], [0, 1]);
  pushTri(bBL, fBL, bTL, [0, 0], [1, 0], [0, 1]);
  pushTri(fBR, bBR, bTR, [0, 0], [1, 0], [1, 1]);
  pushTri(bBL, bBR, fBR, [0, 0], [1, 0], [1, 1]);
  pushTri(bBL, fBR, fBL, [0, 0], [1, 1], [0, 1]);

  const geom = new BufferGeometry();
  geom.setAttribute("position", new Float32BufferAttribute(verts, 3));
  geom.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

function createPartGeometry(kind: HorizonPartKind): BufferGeometry {
  if (kind === "gable") return createGablePrismGeometry();
  if (kind === "shed") return createShedRoofGeometry();
  if (kind === "hip") {
    const hip = new ConeGeometry(0.72, 1, 4);
    hip.rotateY(Math.PI / 4);
    return hip;
  }
  if (kind === "cylinder") {
    return new CylinderGeometry(0.5, 0.5, 1, 10);
  }
  if (kind === "dome") {
    const dome = new SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    dome.translate(0, -0.25, 0);
    return dome;
  }
  return new BoxGeometry(1, 1, 1);
}

/**
 * Merges multiple transformed procedural building parts into a single non-indexed
 * BufferGeometry with consistent position, normal, and UV attributes so complex
 * multi-part buildings render in ONE instanced draw call per material role.
 */
export function mergeHorizonPartGeometries(
  parts: readonly HorizonGeometryPart[],
): BufferGeometry | null {
  if (!parts.length) return null;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const matrix = new Matrix4();
  const pos = new Vector3();
  const quat = new Quaternion();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);

  for (const part of parts) {
    const raw = createPartGeometry(part.kind);
    const geom = raw.index ? raw.toNonIndexed() : raw;
    if (geom !== raw) raw.dispose();

    pos.set(part.offset[0], part.offset[1], part.offset[2]);
    quat.setFromAxisAngle(up, part.yaw ?? 0);
    scale.set(part.size[0], part.size[1], part.size[2]);
    matrix.compose(pos, quat, scale);
    geom.applyMatrix4(matrix);
    geom.computeVertexNormals();

    const posAttr = geom.getAttribute("position");
    const normAttr = geom.getAttribute("normal");
    const uvAttr = geom.getAttribute("uv");

    for (let i = 0; i < posAttr.count; i++) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      if (uvAttr) {
        uvs.push(
          uvAttr.getX(i) * Math.max(0.6, part.size[0]),
          uvAttr.getY(i) * Math.max(0.6, part.size[1]),
        );
      } else {
        uvs.push(0, 0);
      }
    }

    geom.dispose();
  }

  const merged = new BufferGeometry();
  merged.setAttribute("position", new Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  merged.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Returns the exact maximum horizontal (XZ) corner distance from the archetype origin
 * in unit archetype space, taking local part yaw into account. Multiply by
 * `Math.max(scaleX, scaleZ)` to obtain an airtight collision radius in world meters.
 */
export function archetypeFootprintRadius(
  spec: HorizonBuildingArchetypeSpec,
): number {
  let maxR = 0.5;
  for (const part of spec.parts) {
    const yaw = part.yaw ?? 0;
    const cos = Math.abs(Math.cos(yaw));
    const sin = Math.abs(Math.sin(yaw));
    const hx = (part.size[0] * cos + part.size[2] * sin) * 0.5;
    const hz = (part.size[0] * sin + part.size[2] * cos) * 0.5;
    const cornerR = Math.hypot(Math.abs(part.offset[0]) + hx, Math.abs(part.offset[2]) + hz);
    if (cornerR > maxR) maxR = cornerR;
  }
  return maxR;
}

export function compileHorizonArchetype(
  spec: HorizonBuildingArchetypeSpec,
): CompiledHorizonArchetype {
  const wallParts = spec.parts.filter((p) => p.role === "wall");
  const roofParts = spec.parts.filter((p) => p.role === "roof");
  const trimParts = spec.parts.filter((p) => p.role === "trim");
  const glazingParts = spec.parts.filter((p) => p.role === "glazing");
  const accentParts = spec.parts.filter((p) => p.role === "accent");

  const wallGeometry =
    mergeHorizonPartGeometries(wallParts) ?? new BoxGeometry(1, 1, 1);
  const roofGeometry =
    mergeHorizonPartGeometries(roofParts) ?? createGablePrismGeometry();
  const trimGeometry = mergeHorizonPartGeometries(trimParts);
  const glazingGeometry = mergeHorizonPartGeometries(glazingParts);
  const accentGeometry = mergeHorizonPartGeometries(accentParts);

  return {
    spec,
    wallGeometry,
    roofGeometry,
    trimGeometry,
    glazingGeometry,
    accentGeometry,
  };
}

// ---------------------------------------------------------------------------
// Architectural detail builders (windows, frames, shutters, posts, ridges,
// dormers, chimneys, curtain walls, brise-soleil, balconies) so EVERY
// background/midground building matches foreground architectural quality.
// ---------------------------------------------------------------------------

/** Adds a stone plinth, corner timber/stone pilasters, and cornice/belt trim to a rectangular mass. */
function addStructuralFrame(
  parts: HorizonGeometryPart[],
  cx: number,
  baseY: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  options: { plinth?: boolean; posts?: boolean; beltY?: number; cornice?: boolean } = {},
) {
  const { plinth = true, posts = true, beltY, cornice = true } = options;
  if (plinth) {
    parts.push({
      kind: "box",
      role: "trim",
      offset: [cx, baseY + 0.04, cz],
      size: [w + 0.035, 0.08, d + 0.035],
    });
  }
  if (posts) {
    const pw = Math.min(0.055, w * 0.08);
    const pd = Math.min(0.055, d * 0.08);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.push({
          kind: "box",
          role: "trim",
          offset: [cx + sx * (w / 2 - pw * 0.2), baseY + h / 2, cz + sz * (d / 2 - pd * 0.2)],
          size: [pw, h, pd],
        });
      }
    }
  }
  if (beltY !== undefined) {
    parts.push({
      kind: "box",
      role: "trim",
      offset: [cx, beltY, cz],
      size: [w + 0.04, 0.036, d + 0.04],
    });
  }
  if (cornice) {
    parts.push({
      kind: "box",
      role: "trim",
      offset: [cx, baseY + h - 0.02, cz],
      size: [w + 0.05, 0.042, d + 0.05],
    });
  }
}

/** Places a row of framed windows (with sill/lintel and optional shutters/warm lit panes) on ±Z or ±X faces. */
function addWindowRow(
  parts: HorizonGeometryPart[],
  opts: {
    cx: number;
    y: number;
    cz: number;
    span: number;
    halfDepth: number;
    count: number;
    winW: number;
    winH: number;
    axis: "z" | "x";
    sides?: readonly (-1 | 1)[];
    shutters?: boolean;
    sills?: boolean;
    litIndex?: number;
  },
) {
  const {
    cx,
    y,
    cz,
    span,
    halfDepth,
    count,
    winW,
    winH,
    axis,
    sides = [1, -1],
    shutters = false,
    sills = true,
    litIndex = -1,
  } = opts;
  const step = span / (count + 0.4);
  for (const side of sides) {
    for (let i = 0; i < count; i++) {
      const along = -span / 2 + step * (i + 0.7);
      const isLit = litIndex >= 0 && (i === litIndex || (count > 2 && i === litIndex + 2));
      const role: HorizonPartRole = isLit ? "accent" : "glazing";

      if (axis === "z") {
        const z = cz + side * (halfDepth + 0.012);
        parts.push({ kind: "box", role, offset: [cx + along, y, z], size: [winW, winH, 0.024] });
        if (sills) {
          parts.push({
            kind: "box",
            role: "trim",
            offset: [cx + along, y - winH / 2 - 0.015, z + side * 0.012],
            size: [winW + 0.036, 0.024, 0.036],
          });
          parts.push({
            kind: "box",
            role: "trim",
            offset: [cx + along, y + winH / 2 + 0.014, z + side * 0.008],
            size: [winW + 0.032, 0.022, 0.028],
          });
        }
        if (shutters) {
          for (const sh of [-1, 1]) {
            parts.push({
              kind: "box",
              role: "accent",
              offset: [cx + along + sh * (winW * 0.5 + 0.024), y, z + side * 0.006],
              size: [0.034, winH * 0.98, 0.018],
            });
          }
        }
      } else {
        const x = cx + side * (halfDepth + 0.012);
        parts.push({ kind: "box", role, offset: [x, y, cz + along], size: [0.024, winH, winW] });
        if (sills) {
          parts.push({
            kind: "box",
            role: "trim",
            offset: [x + side * 0.012, y - winH / 2 - 0.015, cz + along],
            size: [0.036, 0.024, winW + 0.036],
          });
          parts.push({
            kind: "box",
            role: "trim",
            offset: [x + side * 0.008, y + winH / 2 + 0.014, cz + along],
            size: [0.028, 0.022, winW + 0.032],
          });
        }
        if (shutters) {
          for (const sh of [-1, 1]) {
            parts.push({
              kind: "box",
              role: "accent",
              offset: [x + side * 0.006, y, cz + along + sh * (winW * 0.5 + 0.024)],
              size: [0.018, winH * 0.98, 0.034],
            });
          }
        }
      }
    }
  }
}

/** Adds a gable roof plus crisp top ridge beam/cap and optional brick/stone chimney. */
function addGableRoof(
  parts: HorizonGeometryPart[],
  cx: number,
  y: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  yaw = 0,
) {
  parts.push({ kind: "gable", role: "roof", offset: [cx, y, cz], size: [w, h, d], yaw });
  // Ridge cap seated solidly along the gable apex
  parts.push({
    kind: "box",
    role: "accent",
    offset: [cx, y + h / 2 - 0.004, cz],
    size: [w + 0.02, 0.044, 0.05],
    yaw,
  });
}

function addChimney(
  parts: HorizonGeometryPart[],
  x: number,
  baseY: number,
  z: number,
  h: number,
  w = 0.09,
) {
  // Extend chimney shaft well below baseY so it always embeds deeply into pitched roofs
  const embed = 0.26;
  parts.push({
    kind: "box",
    role: "trim",
    offset: [x, baseY + (h - embed) / 2, z],
    size: [w, h + embed, w],
  });
  parts.push({
    kind: "box",
    role: "accent",
    offset: [x, baseY + h + 0.008, z],
    size: [w * 1.28, 0.036, w * 1.28],
  });
}

function addDormer(
  parts: HorizonGeometryPart[],
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw = 0,
) {
  const dirZ = Math.cos(yaw);
  const dirX = Math.sin(yaw);
  const backD = d * 1.45;
  const bx = x - dirX * (d * 0.22);
  const bz = z - dirZ * (d * 0.22);
  parts.push({ kind: "box", role: "wall", offset: [bx, y - 0.02, bz], size: [w, h + 0.04, backD], yaw });
  parts.push({
    kind: "gable",
    role: "roof",
    offset: [bx, y + h * 0.62, bz],
    size: [backD + 0.05, h * 0.52, w + 0.05],
    yaw: yaw + Math.PI / 2,
  });
  parts.push({
    kind: "box",
    role: "glazing",
    offset: [x + dirX * (d / 2 + 0.01), y - 0.01, z + dirZ * (d / 2 + 0.01)],
    size: [w * 0.62, h * 0.62, 0.02],
    yaw,
  });
}

/** Adds continuous commercial curtain-wall glazing bands + spandrel floor slabs to a Metro mass. */
function addMetroCurtainWall(
  parts: HorizonGeometryPart[],
  cx: number,
  baseY: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  floors: number,
  options: { ribs?: boolean; sunshades?: boolean; litFloor?: number } = {},
) {
  const { ribs = false, sunshades = false, litFloor = 1 } = options;
  const usableH = h - 0.06;
  const step = usableH / floors;

  for (let f = 0; f < floors; f++) {
    const fy = baseY + 0.04 + (f + 0.5) * step;
    const bandH = step * 0.60;
    const isLit = f === litFloor || (floors >= 5 && f === floors - 2);
    const frontRole: HorizonPartRole = isLit ? "accent" : "glazing";

    for (const side of [-1, 1]) {
      parts.push({
        kind: "box",
        role: side === 1 ? frontRole : "glazing",
        offset: [cx, fy, cz + side * (d / 2 + 0.01)],
        size: [w * 0.88, bandH, 0.022],
      });
      parts.push({
        kind: "box",
        role: "glazing",
        offset: [cx + side * (w / 2 + 0.01), fy, cz],
        size: [0.022, bandH, d * 0.88],
      });
    }
    if (sunshades) {
      parts.push({
        kind: "box",
        role: "trim",
        offset: [cx, fy + bandH * 0.56, cz],
        size: [w + 0.08, 0.024, d + 0.08],
      });
    }
  }

  if (ribs) {
    const ribCount = 3;
    for (let i = 0; i <= ribCount; i++) {
      const rx = cx - w * 0.42 + (i / ribCount) * (w * 0.84);
      for (const side of [-1, 1]) {
        parts.push({
          kind: "box",
          role: "trim",
          offset: [rx, baseY + h / 2, cz + side * (d / 2 + 0.02)],
          size: [0.036, h * 0.94, 0.03],
        });
      }
    }
  }
}

const DEFAULT_LOD_RETENTION: HorizonLodRetention = {
  preservesSilhouetteAtFarLod: true,
  preservesRoofProfile: true,
  preservesFacadeTexture: true,
};

// ---------------------------------------------------------------------------
// 24 Richly Detailed, Uniquely Silhouetted Architectural Archetypes
// (6 per environment across Rural Homestead, Machiya Village, Civic Square, Metro Core)
// ---------------------------------------------------------------------------

function buildRuralArchetypes(): HorizonBuildingArchetypeSpec[] {
  // 1. L-Shaped Farmhouse with Wrap Porch, Dormer, Brick Chimney & Shuttered Windows
  const lFarm: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.08, 0.44, -0.10], size: [0.82, 0.88, 0.54] },
    { kind: "box", role: "wall", offset: [0.22, 0.36, 0.22], size: [0.42, 0.72, 0.42] },
    // Porch deck + wooden support posts + shed porch roof
    { kind: "box", role: "trim", offset: [-0.22, 0.04, 0.27], size: [0.46, 0.08, 0.22] },
    { kind: "box", role: "trim", offset: [-0.41, 0.24, 0.35], size: [0.038, 0.36, 0.038] },
    { kind: "box", role: "trim", offset: [-0.22, 0.24, 0.35], size: [0.038, 0.36, 0.038] },
    { kind: "box", role: "trim", offset: [-0.03, 0.24, 0.35], size: [0.038, 0.36, 0.038] },
    { kind: "shed", role: "roof", offset: [-0.22, 0.48, 0.27], size: [0.50, 0.13, 0.26] },
    // Entry door
    { kind: "box", role: "accent", offset: [-0.22, 0.21, 0.18], size: [0.11, 0.28, 0.03] },
  ];
  addStructuralFrame(lFarm, -0.08, 0, -0.10, 0.82, 0.88, 0.54, { beltY: 0.46 });
  addStructuralFrame(lFarm, 0.22, 0, 0.22, 0.42, 0.72, 0.42);
  addWindowRow(lFarm, { cx: -0.08, y: 0.66, cz: -0.10, span: 0.66, halfDepth: 0.27, count: 3, winW: 0.095, winH: 0.16, axis: "z", shutters: true, litIndex: 1 });
  addWindowRow(lFarm, { cx: -0.08, y: 0.26, cz: -0.10, span: 0.66, halfDepth: 0.27, count: 2, winW: 0.10, winH: 0.15, axis: "z", sides: [-1], shutters: true });
  addWindowRow(lFarm, { cx: 0.22, y: 0.50, cz: 0.22, span: 0.24, halfDepth: 0.21, count: 1, winW: 0.10, winH: 0.15, axis: "z", sides: [1], shutters: true, litIndex: 0 });
  addWindowRow(lFarm, { cx: 0.22, y: 0.22, cz: 0.22, span: 0.28, halfDepth: 0.21, count: 2, winW: 0.08, winH: 0.14, axis: "x", sides: [1], shutters: false });
  addGableRoof(lFarm, -0.08, 1.05, -0.10, 0.90, 0.36, 0.64);
  addGableRoof(lFarm, 0.22, 0.86, 0.22, 0.48, 0.28, 0.48, Math.PI / 2);
  addDormer(lFarm, -0.22, 0.96, 0.14, 0.16, 0.15, 0.16, 0);
  addChimney(lFarm, -0.34, 0.96, -0.22, 0.34);

  // 2. Gambrel Timber Barn with Cylindrical Grain Silo & Cross-Braced Doors
  const gambrelBarn: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.08, 0.46, 0], size: [0.76, 0.92, 0.62] },
    // Stepped gambrel roof silhouette (lower steep slope + upper gable crown)
    { kind: "box", role: "roof", offset: [-0.08, 1.02, 0], size: [0.84, 0.20, 0.68] },
    // Attached cylindrical grain silo + conical cap + vertical ladder band
    { kind: "cylinder", role: "wall", offset: [0.42, 0.62, -0.12], size: [0.28, 1.24, 0.28] },
    { kind: "hip", role: "roof", offset: [0.42, 1.33, -0.12], size: [0.31, 0.24, 0.31] },
    { kind: "box", role: "trim", offset: [0.42, 0.36, -0.12], size: [0.30, 0.03, 0.30] },
    { kind: "box", role: "trim", offset: [0.42, 0.72, -0.12], size: [0.30, 0.03, 0.30] },
    { kind: "box", role: "trim", offset: [0.42, 1.06, -0.12], size: [0.30, 0.03, 0.30] },
    // Side implement lean-to
    { kind: "box", role: "wall", offset: [-0.08, 0.22, -0.40], size: [0.56, 0.44, 0.22] },
    { kind: "shed", role: "roof", offset: [-0.08, 0.50, -0.40], size: [0.62, 0.15, 0.28], yaw: Math.PI },
    // Double barn doors + white/timber trim cross framing
    { kind: "box", role: "accent", offset: [-0.08, 0.26, 0.32], size: [0.26, 0.44, 0.03] },
    { kind: "box", role: "trim", offset: [-0.08, 0.26, 0.335], size: [0.29, 0.035, 0.02] },
    { kind: "box", role: "trim", offset: [-0.08, 0.26, 0.335], size: [0.03, 0.45, 0.02] },
    // Hayloft door + hoist beam
    { kind: "box", role: "accent", offset: [-0.08, 0.72, 0.32], size: [0.16, 0.18, 0.03] },
    { kind: "box", role: "trim", offset: [-0.08, 0.88, 0.37], size: [0.04, 0.04, 0.16] },
  ];
  addStructuralFrame(gambrelBarn, -0.08, 0, 0, 0.76, 0.92, 0.62, { beltY: 0.54 });
  addWindowRow(gambrelBarn, { cx: -0.08, y: 0.32, cz: 0, span: 0.46, halfDepth: 0.38, count: 3, winW: 0.09, winH: 0.13, axis: "x", sides: [-1], litIndex: 1 });
  addWindowRow(gambrelBarn, { cx: -0.08, y: 0.72, cz: 0, span: 0.54, halfDepth: 0.31, count: 2, winW: 0.09, winH: 0.13, axis: "z", sides: [-1] });
  addGableRoof(gambrelBarn, -0.08, 1.24, 0, 0.86, 0.28, 0.50);
  // Roof cupola vent seated solidly into the gable ridge
  gambrelBarn.push(
    { kind: "box", role: "trim", offset: [-0.08, 1.36, 0], size: [0.14, 0.22, 0.14] },
    { kind: "hip", role: "roof", offset: [-0.08, 1.50, 0], size: [0.18, 0.10, 0.18] },
  );

  // 3. U-Shaped Courtyard Farmstead Compound
  const uFarm: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.46, -0.20], size: [0.94, 0.92, 0.46] },
    { kind: "box", role: "wall", offset: [-0.34, 0.34, 0.20], size: [0.28, 0.68, 0.44] },
    { kind: "box", role: "wall", offset: [0.34, 0.30, 0.18], size: [0.28, 0.60, 0.40] },
    { kind: "box", role: "accent", offset: [0, 0.20, 0.04], size: [0.14, 0.30, 0.03] },
    { kind: "shed", role: "roof", offset: [0, 0.42, 0.10], size: [0.34, 0.10, 0.16] },
    { kind: "shed", role: "roof", offset: [-0.34, 0.75, 0.20], size: [0.34, 0.17, 0.48], yaw: Math.PI / 2 },
    { kind: "shed", role: "roof", offset: [0.34, 0.67, 0.18], size: [0.34, 0.16, 0.44], yaw: -Math.PI / 2 },
  ];
  addStructuralFrame(uFarm, 0, 0, -0.20, 0.94, 0.92, 0.46, { beltY: 0.48 });
  addStructuralFrame(uFarm, -0.34, 0, 0.20, 0.28, 0.68, 0.44);
  addStructuralFrame(uFarm, 0.34, 0, 0.18, 0.28, 0.60, 0.40);
  addWindowRow(uFarm, { cx: 0, y: 0.68, cz: -0.20, span: 0.72, halfDepth: 0.23, count: 3, winW: 0.09, winH: 0.15, axis: "z", sides: [-1], shutters: true, litIndex: 1 });
  addWindowRow(uFarm, { cx: 0, y: 0.68, cz: -0.20, span: 0.26, halfDepth: 0.23, count: 1, winW: 0.10, winH: 0.15, axis: "z", sides: [1], shutters: true, litIndex: 0 });
  addWindowRow(uFarm, { cx: -0.34, y: 0.44, cz: 0.20, span: 0.30, halfDepth: 0.14, count: 2, winW: 0.08, winH: 0.14, axis: "x", sides: [-1, 1] });
  addWindowRow(uFarm, { cx: 0.34, y: 0.38, cz: 0.18, span: 0.28, halfDepth: 0.14, count: 2, winW: 0.08, winH: 0.13, axis: "x", sides: [-1, 1], litIndex: 0 });
  addGableRoof(uFarm, 0, 1.09, -0.20, 1.02, 0.36, 0.56);
  addChimney(uFarm, 0.26, 1.04, -0.26, 0.32);

  // 4. Stepped Stone Mill & Granary Tower with Hipped Slate Roof
  const granary: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.14, 0.58, -0.02], size: [0.56, 1.16, 0.58] },
    { kind: "box", role: "wall", offset: [0.28, 0.30, 0.06], size: [0.38, 0.60, 0.46] },
    { kind: "hip", role: "roof", offset: [-0.14, 1.32, -0.02], size: [0.68, 0.36, 0.70] },
    { kind: "shed", role: "roof", offset: [0.29, 0.68, 0.06], size: [0.44, 0.18, 0.52], yaw: -Math.PI / 2 },
    // Projecting timber hoist gable + grounded stone side buttress
    { kind: "box", role: "trim", offset: [-0.14, 0.96, 0.30], size: [0.18, 0.22, 0.16] },
    { kind: "gable", role: "roof", offset: [-0.14, 1.11, 0.30], size: [0.20, 0.12, 0.24], yaw: Math.PI / 2 },
    { kind: "box", role: "accent", offset: [-0.43, 0.22, -0.02], size: [0.10, 0.44, 0.24] },
    { kind: "box", role: "accent", offset: [0.28, 0.18, 0.30], size: [0.13, 0.28, 0.03] },
  ];
  addStructuralFrame(granary, -0.14, 0, -0.02, 0.56, 1.16, 0.58, { beltY: 0.56 });
  addStructuralFrame(granary, 0.28, 0, 0.06, 0.38, 0.60, 0.46);
  addWindowRow(granary, { cx: -0.14, y: 0.78, cz: -0.02, span: 0.42, halfDepth: 0.29, count: 2, winW: 0.09, winH: 0.15, axis: "z", litIndex: 0 });
  addWindowRow(granary, { cx: -0.14, y: 0.34, cz: -0.02, span: 0.42, halfDepth: 0.29, count: 2, winW: 0.09, winH: 0.15, axis: "z" });
  addWindowRow(granary, { cx: 0.28, y: 0.38, cz: 0.06, span: 0.32, halfDepth: 0.19, count: 2, winW: 0.08, winH: 0.13, axis: "x", sides: [1], litIndex: 1 });
  addChimney(granary, 0.16, 0.74, -0.08, 0.34);

  // 5. Steep-Roofed Alpine Dormer Cottage with Timber Balcony & Firewood Shed
  const chalet: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.06, 0.40, 0], size: [0.76, 0.80, 0.62] },
    // Firewood lean-to shed
    { kind: "box", role: "wall", offset: [0.40, 0.20, -0.04], size: [0.24, 0.40, 0.46] },
    { kind: "shed", role: "roof", offset: [0.41, 0.46, -0.04], size: [0.30, 0.14, 0.52], yaw: -Math.PI / 2 },
    // Cantilevered upper balcony + wooden rail
    { kind: "box", role: "trim", offset: [-0.06, 0.44, 0.36], size: [0.64, 0.04, 0.14] },
    { kind: "box", role: "accent", offset: [-0.06, 0.52, 0.42], size: [0.64, 0.11, 0.028] },
    { kind: "box", role: "accent", offset: [-0.06, 0.18, 0.32], size: [0.12, 0.28, 0.03] },
  ];
  addStructuralFrame(chalet, -0.06, 0, 0, 0.76, 0.80, 0.62, { beltY: 0.42 });
  addWindowRow(chalet, { cx: -0.06, y: 0.62, cz: 0, span: 0.62, halfDepth: 0.31, count: 3, winW: 0.085, winH: 0.15, axis: "z", shutters: true, litIndex: 1 });
  addWindowRow(chalet, { cx: -0.06, y: 0.22, cz: 0, span: 0.58, halfDepth: 0.31, count: 2, winW: 0.10, winH: 0.14, axis: "z", sides: [-1], shutters: true });
  addWindowRow(chalet, { cx: -0.06, y: 0.42, cz: 0, span: 0.46, halfDepth: 0.38, count: 2, winW: 0.085, winH: 0.14, axis: "x", sides: [-1], shutters: true });
  addGableRoof(chalet, -0.06, 1.02, 0, 0.88, 0.46, 0.76);
  addDormer(chalet, -0.22, 0.94, 0.22, 0.16, 0.16, 0.16, 0);
  addDormer(chalet, 0.10, 0.94, 0.22, 0.16, 0.16, 0.16, 0);
  addChimney(chalet, -0.26, 1.08, -0.14, 0.30);

  // 6. Orchard Timber Barn with Glazed Conservatory Wing & Clerestory Monitor
  const conservatory: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.14, 0.40, -0.06], size: [0.70, 0.80, 0.58] },
    // Sunlit glazed greenhouse / conservatory annex on +X
    { kind: "box", role: "trim", offset: [0.34, 0.10, 0.06], size: [0.34, 0.20, 0.48] },
    { kind: "box", role: "glazing", offset: [0.34, 0.34, 0.06], size: [0.32, 0.30, 0.46] },
    { kind: "gable", role: "glazing", offset: [0.34, 0.58, 0.06], size: [0.34, 0.18, 0.48], yaw: Math.PI / 2 },
    // Greenhouse ribs
    { kind: "box", role: "trim", offset: [0.34, 0.34, -0.17], size: [0.34, 0.32, 0.025] },
    { kind: "box", role: "trim", offset: [0.34, 0.34, 0.06], size: [0.34, 0.32, 0.025] },
    { kind: "box", role: "trim", offset: [0.34, 0.34, 0.29], size: [0.34, 0.32, 0.025] },
    // Clerestory ridge monitor seated deeply into main barn gable
    { kind: "box", role: "wall", offset: [-0.14, 1.03, -0.06], size: [0.42, 0.24, 0.22] },
    { kind: "box", role: "glazing", offset: [-0.14, 1.09, 0.055], size: [0.36, 0.08, 0.02] },
    { kind: "gable", role: "roof", offset: [-0.14, 1.19, -0.06], size: [0.46, 0.12, 0.28] },
    { kind: "box", role: "accent", offset: [-0.14, 0.20, 0.24], size: [0.18, 0.32, 0.03] },
  ];
  addStructuralFrame(conservatory, -0.14, 0, -0.06, 0.70, 0.80, 0.58, { beltY: 0.42 });
  addWindowRow(conservatory, { cx: -0.14, y: 0.58, cz: -0.06, span: 0.54, halfDepth: 0.29, count: 3, winW: 0.09, winH: 0.14, axis: "z", litIndex: 0 });
  addWindowRow(conservatory, { cx: -0.14, y: 0.36, cz: -0.06, span: 0.44, halfDepth: 0.35, count: 2, winW: 0.09, winH: 0.14, axis: "x", sides: [-1] });
  addGableRoof(conservatory, -0.14, 0.94, -0.06, 0.78, 0.28, 0.66);

  return [
    {
      id: "rural-l-farmhouse",
      label: "L-Shaped Farmhouse with Wrap Porch & Dormer",
      environments: ["homestead"],
      footprint: "l-shape",
      roofProfile: "gabled",
      modularAssetId: "unity-pack-04-rural-farmhouse",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: lFarm,
    },
    {
      id: "rural-gambrel-barn-silo",
      label: "Gambrel Timber Barn with Cylindrical Grain Silo",
      environments: ["homestead"],
      footprint: "gambrel-silo",
      roofProfile: "gambrel",
      modularAssetId: "unity-pack-04-rural-barn",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: gambrelBarn,
    },
    {
      id: "rural-u-barn-compound",
      label: "U-Shaped Courtyard Farmstead Compound",
      environments: ["homestead"],
      footprint: "u-shape",
      roofProfile: "asymmetric-shed",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: uFarm,
    },
    {
      id: "rural-stepped-granary",
      label: "Stepped Stone Mill & Granary Tower",
      environments: ["homestead"],
      footprint: "stepped",
      roofProfile: "hipped",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: granary,
    },
    {
      id: "rural-alpine-cottage",
      label: "Steep-Roofed Dormer Cottage with Timber Balcony",
      environments: ["homestead"],
      footprint: "gable-wing",
      roofProfile: "gabled",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: chalet,
    },
    {
      id: "rural-orchard-conservatory",
      label: "Orchard Timber Barn with Glazed Conservatory Wing",
      environments: ["homestead"],
      footprint: "twin-wing",
      roofProfile: "tiered-eaves",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: conservatory,
    },
  ];
}

function buildMachiyaArchetypes(): HorizonBuildingArchetypeSpec[] {
  // Helper for traditional Machiya timber lattice + glowing shoji bay bands
  const addShojiBays = (
    parts: HorizonGeometryPart[],
    cx: number,
    y: number,
    cz: number,
    w: number,
    h: number,
    halfD: number,
    bays: number,
    axis: "z" | "x",
    sides: readonly (-1 | 1)[] = [1, -1],
    warmLit = false,
  ) => {
    const step = (w * 0.84) / bays;
    for (const side of sides) {
      for (let i = 0; i < bays; i++) {
        const along = -w * 0.42 + (i + 0.5) * step;
        const paneRole: HorizonPartRole = warmLit && i % 2 === 0 ? "accent" : "glazing";
        if (axis === "z") {
          const z = cz + side * (halfD + 0.012);
          parts.push({ kind: "box", role: paneRole, offset: [cx + along, y, z], size: [step * 0.78, h, 0.02] });
          // Vertical timber muntin post between bays
          parts.push({ kind: "box", role: "trim", offset: [cx + along - step * 0.5, y, z + side * 0.008], size: [0.032, h + 0.06, 0.032] });
        } else {
          const x = cx + side * (halfD + 0.012);
          parts.push({ kind: "box", role: paneRole, offset: [x, y, cz + along], size: [0.02, h, step * 0.78] });
          parts.push({ kind: "box", role: "trim", offset: [x + side * 0.008, y, cz + along - step * 0.5], size: [0.032, h + 0.06, 0.032] });
        }
      }
      // Top & bottom timber lintel beams
      if (axis === "z") {
        const z = cz + side * (halfD + 0.018);
        parts.push({ kind: "box", role: "trim", offset: [cx, y + h / 2 + 0.018, z], size: [w * 0.92, 0.034, 0.034] });
        parts.push({ kind: "box", role: "trim", offset: [cx, y - h / 2 - 0.018, z], size: [w * 0.92, 0.034, 0.034] });
      } else {
        const x = cx + side * (halfD + 0.018);
        parts.push({ kind: "box", role: "trim", offset: [x, y + h / 2 + 0.018, cz], size: [0.034, 0.034, w * 0.92] });
        parts.push({ kind: "box", role: "trim", offset: [x, y - h / 2 - 0.018, cz], size: [0.034, 0.034, w * 0.92] });
      }
    }
  };

  // 1. Stepped Two-Tier Machiya Townhouse with Hisashi Eaves, Shoji Bays & Noren Entry
  const steppedMachiya: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.26, 0.05], size: [0.92, 0.52, 0.76] },
    { kind: "box", role: "wall", offset: [0, 0.72, -0.05], size: [0.86, 0.46, 0.58] },
    // Projecting lower hisashi eaves over ground shopfront
    { kind: "shed", role: "roof", offset: [0, 0.55, 0.46], size: [1.02, 0.13, 0.28] },
    // Ground-floor dark koushi timber lattice screen + warm recessed shop door
    { kind: "box", role: "trim", offset: [-0.24, 0.24, 0.44], size: [0.36, 0.36, 0.04] },
    { kind: "box", role: "accent", offset: [0.20, 0.24, 0.44], size: [0.22, 0.38, 0.03] },
    // Glowing paper lantern accent under eaves
    { kind: "cylinder", role: "accent", offset: [0.36, 0.42, 0.48], size: [0.055, 0.10, 0.055] },
  ];
  addStructuralFrame(steppedMachiya, 0, 0, 0.05, 0.92, 0.52, 0.76);
  addStructuralFrame(steppedMachiya, 0, 0.50, -0.05, 0.86, 0.46, 0.58, { plinth: false });
  addShojiBays(steppedMachiya, 0, 0.73, -0.05, 0.84, 0.24, 0.29, 4, "z", [1, -1], true);
  addShojiBays(steppedMachiya, 0, 0.73, -0.05, 0.56, 0.22, 0.43, 2, "x", [1, -1], false);
  addGableRoof(steppedMachiya, 0, 1.11, -0.05, 1.04, 0.34, 0.76);

  // 2. L-Shaped Corner Ryokan Inn with Engawa Veranda & Hipped/Gabled Roofs
  const lRyokan: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.10, 0.45, -0.14], size: [0.80, 0.90, 0.52] },
    { kind: "box", role: "wall", offset: [0.24, 0.32, 0.22], size: [0.42, 0.64, 0.48] },
    // Engawa wooden terrace & eaves along front courtyard corner
    { kind: "box", role: "trim", offset: [-0.24, 0.06, 0.20], size: [0.48, 0.10, 0.20] },
    { kind: "shed", role: "roof", offset: [-0.24, 0.46, 0.22], size: [0.54, 0.12, 0.24] },
    { kind: "hip", role: "roof", offset: [-0.10, 1.06, -0.14], size: [0.96, 0.34, 0.68] },
    { kind: "box", role: "accent", offset: [-0.10, 1.21, -0.14], size: [0.09, 0.08, 0.09] },
    // Timber garden gate wall connecting L-wings
    { kind: "box", role: "trim", offset: [-0.26, 0.18, 0.38], size: [0.44, 0.28, 0.05] },
  ];
  addStructuralFrame(lRyokan, -0.10, 0, -0.14, 0.80, 0.90, 0.52, { beltY: 0.46 });
  addStructuralFrame(lRyokan, 0.24, 0, 0.22, 0.42, 0.64, 0.48, { beltY: 0.34 });
  addShojiBays(lRyokan, -0.10, 0.68, -0.14, 0.78, 0.22, 0.26, 3, "z", [1, -1], true);
  addShojiBays(lRyokan, -0.10, 0.24, -0.14, 0.72, 0.24, 0.26, 3, "z", [1], false);
  addShojiBays(lRyokan, 0.24, 0.46, 0.22, 0.44, 0.20, 0.21, 2, "x", [1, -1], true);
  addGableRoof(lRyokan, 0.24, 0.78, 0.22, 0.56, 0.28, 0.54, Math.PI / 2);

  // 3. Merchant Residence + Tall White-Plaster Kura Storehouse Annex
  const kuraMerchant: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.18, 0.42, 0.04], size: [0.56, 0.84, 0.70] },
    { kind: "box", role: "wall", offset: [0.28, 0.54, -0.06], size: [0.40, 1.08, 0.56] },
    // Dark wooden wainscoting skirt on kura base
    { kind: "box", role: "trim", offset: [0.28, 0.22, -0.06], size: [0.43, 0.42, 0.59] },
    // Small heavily framed shuttered kura upper window
    { kind: "box", role: "accent", offset: [0.28, 0.82, 0.24], size: [0.13, 0.15, 0.04] },
    { kind: "box", role: "trim", offset: [0.28, 0.91, 0.26], size: [0.18, 0.03, 0.08] },
    // Lower hisashi eaves on merchant house
    { kind: "shed", role: "roof", offset: [-0.18, 0.48, 0.45], size: [0.64, 0.11, 0.20] },
    { kind: "box", role: "accent", offset: [-0.18, 0.20, 0.40], size: [0.20, 0.34, 0.03] },
  ];
  addStructuralFrame(kuraMerchant, -0.18, 0, 0.04, 0.56, 0.84, 0.70, { beltY: 0.44 });
  addStructuralFrame(kuraMerchant, 0.28, 0, -0.06, 0.40, 1.08, 0.56, { beltY: 0.44 });
  addShojiBays(kuraMerchant, -0.18, 0.64, 0.04, 0.52, 0.20, 0.35, 3, "z", [1, -1], true);
  addShojiBays(kuraMerchant, -0.18, 0.64, 0.04, 0.64, 0.20, 0.28, 3, "x", [-1], false);
  addGableRoof(kuraMerchant, -0.18, 0.98, 0.04, 0.68, 0.30, 0.82);
  addGableRoof(kuraMerchant, 0.28, 1.24, -0.06, 0.54, 0.34, 0.68, Math.PI / 2);

  // 4. U-Shaped Courtyard Teahouse with Wooden Entry Gatehouse
  const uTeahouse: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.44, -0.18], size: [0.92, 0.88, 0.46] },
    { kind: "box", role: "wall", offset: [-0.34, 0.30, 0.18], size: [0.26, 0.60, 0.42] },
    { kind: "box", role: "wall", offset: [0.34, 0.30, 0.18], size: [0.26, 0.60, 0.42] },
    // Wooden entry gatehouse bridging front courtyard
    { kind: "box", role: "trim", offset: [-0.14, 0.22, 0.38], size: [0.06, 0.40, 0.06] },
    { kind: "box", role: "trim", offset: [0.14, 0.22, 0.38], size: [0.06, 0.40, 0.06] },
    { kind: "gable", role: "roof", offset: [0, 0.48, 0.38], size: [0.42, 0.14, 0.20] },
    { kind: "box", role: "accent", offset: [0, 0.19, 0.06], size: [0.22, 0.32, 0.03] },
  ];
  addStructuralFrame(uTeahouse, 0, 0, -0.18, 0.92, 0.88, 0.46, { beltY: 0.44 });
  addStructuralFrame(uTeahouse, -0.34, 0, 0.18, 0.26, 0.60, 0.42);
  addStructuralFrame(uTeahouse, 0.34, 0, 0.18, 0.26, 0.60, 0.42);
  addShojiBays(uTeahouse, 0, 0.66, -0.18, 0.86, 0.22, 0.23, 4, "z", [1, -1], true);
  addShojiBays(uTeahouse, -0.34, 0.34, 0.18, 0.36, 0.22, 0.13, 2, "x", [-1, 1], false);
  addShojiBays(uTeahouse, 0.34, 0.34, 0.18, 0.36, 0.22, 0.13, 2, "x", [-1, 1], true);
  addGableRoof(uTeahouse, 0, 1.04, -0.18, 1.04, 0.34, 0.60);
  addGableRoof(uTeahouse, -0.34, 0.72, 0.18, 0.36, 0.22, 0.50, Math.PI / 2);
  addGableRoof(uTeahouse, 0.34, 0.72, 0.18, 0.36, 0.22, 0.50, Math.PI / 2);

  // 5. Tall Slender 2.5-Storey Town Merchant House with Dual Hisashi Eaves
  const tallTownhouse: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.22, 0.04], size: [0.68, 0.44, 0.86] },
    { kind: "box", role: "wall", offset: [0, 0.78, -0.02], size: [0.64, 0.68, 0.78] },
    // Dual projecting hisashi eaves (ground + mid level)
    { kind: "shed", role: "roof", offset: [0, 0.42, 0.48], size: [0.74, 0.11, 0.22] },
    { kind: "shed", role: "roof", offset: [0, 0.82, 0.46], size: [0.72, 0.10, 0.18] },
    { kind: "box", role: "accent", offset: [-0.14, 0.20, 0.42], size: [0.22, 0.34, 0.03] },
    { kind: "box", role: "trim", offset: [0.16, 0.20, 0.42], size: [0.22, 0.34, 0.03] },
  ];
  addStructuralFrame(tallTownhouse, 0, 0, 0, 0.64, 1.12, 0.82, { beltY: 0.42 });
  addShojiBays(tallTownhouse, 0, 0.62, 0, 0.58, 0.20, 0.41, 3, "z", [1, -1], true);
  addShojiBays(tallTownhouse, 0, 0.96, 0, 0.56, 0.16, 0.41, 3, "z", [1, -1], false);
  addShojiBays(tallTownhouse, 0, 0.62, 0, 0.72, 0.20, 0.32, 3, "x", [1, -1], false);
  addGableRoof(tallTownhouse, 0, 1.30, 0, 0.78, 0.36, 0.96);
  addDormer(tallTownhouse, 0, 1.24, 0.32, 0.18, 0.14, 0.16, 0);

  // 6. Tiered Double-Eave Hillside Shrine / Hall Pavilion (Irimoya Silhouette)
  const pavilion: HorizonGeometryPart[] = [
    // Raised stone terrace plinth
    { kind: "box", role: "trim", offset: [0, 0.08, 0], size: [0.96, 0.16, 0.88] },
    // Lower pavilion hall + deep wrap eaves
    { kind: "box", role: "wall", offset: [0, 0.38, 0], size: [0.76, 0.46, 0.68] },
    { kind: "hip", role: "roof", offset: [0, 0.70, 0], size: [1.06, 0.22, 0.98] },
    // Upper recessed lantern tier
    { kind: "box", role: "wall", offset: [0, 0.90, 0], size: [0.54, 0.32, 0.48] },
    // Stepped upper irimoya roof (hip skirt + top gable crown + ridge finial)
    { kind: "hip", role: "roof", offset: [0, 1.14, 0], size: [0.80, 0.20, 0.74] },
    { kind: "gable", role: "roof", offset: [0, 1.21, 0], size: [0.56, 0.24, 0.42] },
    { kind: "box", role: "accent", offset: [0, 1.32, 0], size: [0.60, 0.044, 0.055] },
    // Entrance steps + warm shrine doors
    { kind: "box", role: "trim", offset: [0, 0.05, 0.48], size: [0.34, 0.10, 0.14] },
    { kind: "box", role: "accent", offset: [0, 0.36, 0.35], size: [0.26, 0.36, 0.03] },
  ];
  addStructuralFrame(pavilion, 0, 0.16, 0, 0.76, 0.46, 0.68, { plinth: false });
  addShojiBays(pavilion, 0, 0.38, 0, 0.70, 0.24, 0.34, 3, "z", [-1], true);
  addShojiBays(pavilion, 0, 0.38, 0, 0.62, 0.24, 0.38, 3, "x", [1, -1], true);
  addShojiBays(pavilion, 0, 0.90, 0, 0.48, 0.18, 0.24, 3, "z", [1, -1], true);

  return [
    {
      id: "machiya-stepped-townhouse",
      label: "Stepped Two-Tier Machiya with Hisashi Eaves & Shoji Bays",
      environments: ["village"],
      footprint: "stepped",
      roofProfile: "gabled",
      modularAssetId: "unity-pack-03-machiya-townhouse",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: steppedMachiya,
    },
    {
      id: "machiya-l-courtyard",
      label: "L-Shaped Corner Ryokan with Engawa Veranda",
      environments: ["village"],
      footprint: "l-shape",
      roofProfile: "hipped",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: lRyokan,
    },
    {
      id: "machiya-double-gable",
      label: "Merchant Residence & Tall Plaster Kura Annex",
      environments: ["village"],
      footprint: "gable-wing",
      roofProfile: "gabled",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: kuraMerchant,
    },
    {
      id: "machiya-u-courtyard-teahouse",
      label: "U-Shaped Courtyard Teahouse with Gatehouse",
      environments: ["village"],
      footprint: "u-shape",
      roofProfile: "gabled",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: uTeahouse,
    },
    {
      id: "machiya-tall-narrow-shop",
      label: "Tall 2.5-Storey Town Merchant Residence",
      environments: ["village"],
      footprint: "terraced",
      roofProfile: "tiered-eaves",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: tallTownhouse,
    },
    {
      id: "machiya-hillside-pavilion",
      label: "Double-Eave Hillside Hall Pavilion",
      environments: ["village"],
      footprint: "pavilion",
      roofProfile: "tiered-eaves",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: pavilion,
    },
  ];
}

function buildCivicArchetypes(): HorizonBuildingArchetypeSpec[] {
  // 1. U-Shaped Neoclassical Limestone Hall with 4-Column Portico & Pediment
  const uHall: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.48, -0.14], size: [0.96, 0.96, 0.50] },
    { kind: "box", role: "wall", offset: [-0.36, 0.42, 0.22], size: [0.26, 0.84, 0.40] },
    { kind: "box", role: "wall", offset: [0.36, 0.42, 0.22], size: [0.26, 0.84, 0.40] },
    // Portico plinth + 4 classical columns + pediment gable
    { kind: "box", role: "trim", offset: [0, 0.06, 0.20], size: [0.38, 0.12, 0.22] },
    ...[-0.14, -0.05, 0.05, 0.14].map((x): HorizonGeometryPart => ({
      kind: "cylinder",
      role: "trim",
      offset: [x, 0.36, 0.26],
      size: [0.042, 0.48, 0.042],
    })),
    { kind: "box", role: "trim", offset: [0, 0.62, 0.22], size: [0.40, 0.05, 0.20] },
    { kind: "gable", role: "roof", offset: [0, 0.70, 0.22], size: [0.24, 0.14, 0.44], yaw: Math.PI / 2 },
    { kind: "box", role: "accent", offset: [0, 0.24, 0.12], size: [0.14, 0.26, 0.03] },
    { kind: "hip", role: "roof", offset: [-0.36, 0.92, 0.22], size: [0.32, 0.18, 0.46] },
    { kind: "hip", role: "roof", offset: [0.36, 0.92, 0.22], size: [0.32, 0.18, 0.46] },
  ];
  addStructuralFrame(uHall, 0, 0, -0.14, 0.96, 0.96, 0.50, { beltY: 0.44 });
  addStructuralFrame(uHall, -0.36, 0, 0.22, 0.26, 0.84, 0.40, { beltY: 0.44 });
  addStructuralFrame(uHall, 0.36, 0, 0.22, 0.26, 0.84, 0.40, { beltY: 0.44 });
  addWindowRow(uHall, { cx: 0, y: 0.72, cz: -0.14, span: 0.82, halfDepth: 0.25, count: 4, winW: 0.08, winH: 0.17, axis: "z", sides: [-1], shutters: true, litIndex: 1 });
  addWindowRow(uHall, { cx: 0, y: 0.85, cz: -0.14, span: 0.30, halfDepth: 0.25, count: 2, winW: 0.068, winH: 0.11, axis: "z", sides: [1], shutters: false, litIndex: 0 });
  addWindowRow(uHall, { cx: 0, y: 0.26, cz: -0.14, span: 0.82, halfDepth: 0.25, count: 4, winW: 0.08, winH: 0.16, axis: "z", sides: [-1], shutters: true });
  addWindowRow(uHall, { cx: -0.36, y: 0.64, cz: 0.22, span: 0.30, halfDepth: 0.13, count: 2, winW: 0.068, winH: 0.16, axis: "x", sides: [-1], shutters: false });
  addWindowRow(uHall, { cx: 0.36, y: 0.64, cz: 0.22, span: 0.30, halfDepth: 0.13, count: 2, winW: 0.068, winH: 0.16, axis: "x", sides: [1], shutters: false, litIndex: 0 });
  addWindowRow(uHall, { cx: -0.36, y: 0.64, cz: 0.22, span: 0.18, halfDepth: 0.20, count: 1, winW: 0.075, winH: 0.16, axis: "z", sides: [1], shutters: true });
  addWindowRow(uHall, { cx: 0.36, y: 0.64, cz: 0.22, span: 0.18, halfDepth: 0.20, count: 1, winW: 0.075, winH: 0.16, axis: "z", sides: [1], shutters: true, litIndex: 0 });
  addGableRoof(uHall, 0, 1.09, -0.14, 1.02, 0.26, 0.58);

  // 2. L-Shaped Mansard Corner Palazzo with Dormers, Balconies & Chimneys
  const mansard: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.08, 0.44, -0.12], size: [0.84, 0.88, 0.54] },
    { kind: "box", role: "wall", offset: [0.22, 0.40, 0.22], size: [0.42, 0.80, 0.44] },
    // Mansard roof decks (hip base + flat cap)
    { kind: "hip", role: "roof", offset: [-0.08, 1.00, -0.12], size: [0.90, 0.24, 0.60] },
    { kind: "box", role: "roof", offset: [-0.08, 1.00, -0.12], size: [0.66, 0.18, 0.36] },
    { kind: "hip", role: "roof", offset: [0.22, 0.92, 0.22], size: [0.48, 0.22, 0.50] },
    // Ground-floor recessed stone arcade bays
    { kind: "box", role: "accent", offset: [-0.26, 0.18, 0.16], size: [0.16, 0.26, 0.03] },
    { kind: "box", role: "accent", offset: [-0.02, 0.18, 0.16], size: [0.16, 0.26, 0.03] },
  ];
  addStructuralFrame(mansard, -0.08, 0, -0.12, 0.84, 0.88, 0.54, { beltY: 0.36 });
  addStructuralFrame(mansard, 0.22, 0, 0.22, 0.42, 0.80, 0.44, { beltY: 0.36 });
  addWindowRow(mansard, { cx: -0.08, y: 0.62, cz: -0.12, span: 0.70, halfDepth: 0.27, count: 3, winW: 0.08, winH: 0.20, axis: "z", sides: [-1], shutters: true, litIndex: 1 });
  addWindowRow(mansard, { cx: -0.24, y: 0.62, cz: -0.12, span: 0.34, halfDepth: 0.27, count: 2, winW: 0.075, winH: 0.19, axis: "z", sides: [1], shutters: false, litIndex: 0 });
  addWindowRow(mansard, { cx: 0.22, y: 0.58, cz: 0.22, span: 0.32, halfDepth: 0.21, count: 2, winW: 0.075, winH: 0.18, axis: "x", sides: [1], shutters: false });
  addWindowRow(mansard, { cx: 0.22, y: 0.58, cz: 0.22, span: 0.24, halfDepth: 0.22, count: 1, winW: 0.09, winH: 0.18, axis: "z", sides: [1], shutters: true, litIndex: 0 });
  addDormer(mansard, -0.26, 0.96, 0.12, 0.12, 0.14, 0.12, 0);
  addDormer(mansard, 0.06, 0.96, 0.12, 0.12, 0.14, 0.12, 0);
  addChimney(mansard, -0.36, 1.02, -0.22, 0.26);
  addChimney(mansard, 0.26, 0.96, 0.22, 0.24);

  // 3. Stepped Civic Ministry with Offset Bell/Clock Tower & Spire
  const clockTower: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.08, 0.40, 0], size: [0.80, 0.80, 0.64] },
    // Offset square clocktower shaft + belfry + spire
    { kind: "box", role: "wall", offset: [0.28, 0.72, 0.02], size: [0.34, 1.44, 0.36] },
    { kind: "box", role: "trim", offset: [0.28, 1.14, 0.02], size: [0.39, 0.05, 0.41] },
    { kind: "box", role: "trim", offset: [0.28, 1.44, 0.02], size: [0.40, 0.06, 0.42] },
    // Illuminated clock faces on all 4 sides
    { kind: "box", role: "accent", offset: [0.28, 1.28, 0.205], size: [0.16, 0.16, 0.03] },
    { kind: "box", role: "glazing", offset: [0.28, 1.28, 0.215], size: [0.14, 0.14, 0.02] },
    { kind: "box", role: "glazing", offset: [0.46, 1.28, 0.02], size: [0.02, 0.14, 0.14] },
    { kind: "box", role: "glazing", offset: [0.28, 1.28, -0.17], size: [0.14, 0.14, 0.02] },
    // Steep pyramidal copper spire seated into tower cornice
    { kind: "hip", role: "roof", offset: [0.28, 1.64, 0.02], size: [0.36, 0.40, 0.38] },
    { kind: "cylinder", role: "accent", offset: [0.28, 1.86, 0.02], size: [0.028, 0.20, 0.028] },
    { kind: "box", role: "accent", offset: [-0.12, 0.18, 0.33], size: [0.18, 0.28, 0.03] },
  ];
  addStructuralFrame(clockTower, -0.08, 0, 0, 0.80, 0.80, 0.64, { beltY: 0.38 });
  addWindowRow(clockTower, { cx: -0.18, y: 0.58, cz: 0, span: 0.46, halfDepth: 0.32, count: 2, winW: 0.08, winH: 0.18, axis: "z", shutters: true, litIndex: 0 });
  addWindowRow(clockTower, { cx: -0.18, y: 0.22, cz: 0, span: 0.46, halfDepth: 0.32, count: 2, winW: 0.08, winH: 0.16, axis: "z", sides: [-1] });
  addWindowRow(clockTower, { cx: -0.08, y: 0.58, cz: 0, span: 0.46, halfDepth: 0.40, count: 2, winW: 0.08, winH: 0.18, axis: "x", sides: [-1], shutters: true });
  addGableRoof(clockTower, -0.08, 0.94, 0, 0.86, 0.28, 0.70);

  // 4. Domed Rotunda Library & Gallery Pavilion
  const rotunda: HorizonGeometryPart[] = [
    // Flanking gallery wings
    { kind: "box", role: "wall", offset: [0, 0.36, 0], size: [0.98, 0.72, 0.56] },
    // Central cylindrical drum + classical dome + cupola lantern
    { kind: "cylinder", role: "wall", offset: [0, 0.78, 0], size: [0.54, 0.44, 0.54] },
    { kind: "cylinder", role: "trim", offset: [0, 0.98, 0], size: [0.58, 0.05, 0.58] },
    { kind: "dome", role: "roof", offset: [0, 1.08, 0], size: [0.54, 0.44, 0.54] },
    { kind: "cylinder", role: "trim", offset: [0, 1.22, 0], size: [0.14, 0.18, 0.14] },
    { kind: "hip", role: "accent", offset: [0, 1.34, 0], size: [0.16, 0.12, 0.16] },
    // Front entry columns, entablature & pediment
    ...[-0.14, -0.05, 0.05, 0.14].map((x): HorizonGeometryPart => ({
      kind: "cylinder",
      role: "trim",
      offset: [x, 0.30, 0.34],
      size: [0.04, 0.48, 0.04],
    })),
    { kind: "box", role: "trim", offset: [0, 0.55, 0.32], size: [0.40, 0.04, 0.16] },
    { kind: "gable", role: "roof", offset: [0, 0.63, 0.32], size: [0.18, 0.14, 0.42], yaw: Math.PI / 2 },
    { kind: "box", role: "roof", offset: [0, 0.74, 0], size: [1.02, 0.05, 0.60] },
    // Drum clerestory windows
    { kind: "box", role: "glazing", offset: [0, 0.82, 0.275], size: [0.16, 0.14, 0.025] },
    { kind: "box", role: "glazing", offset: [0, 0.82, -0.275], size: [0.16, 0.14, 0.025] },
    { kind: "box", role: "glazing", offset: [0.275, 0.82, 0], size: [0.025, 0.14, 0.16] },
    { kind: "box", role: "glazing", offset: [-0.275, 0.82, 0], size: [0.025, 0.14, 0.16] },
  ];
  addStructuralFrame(rotunda, 0, 0, 0, 0.98, 0.72, 0.56, { beltY: 0.36 });
  addWindowRow(rotunda, { cx: 0, y: 0.48, cz: 0, span: 0.84, halfDepth: 0.28, count: 4, winW: 0.09, winH: 0.22, axis: "z", litIndex: 1 });
  addWindowRow(rotunda, { cx: 0, y: 0.48, cz: 0, span: 0.38, halfDepth: 0.49, count: 2, winW: 0.09, winH: 0.22, axis: "x" });

  // 5. Stepped-Gable European Arcade Rowhouse Block
  const arcadeRow: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.48, 0], size: [0.96, 0.96, 0.70] },
    // Recessed ground-floor shopfront windows + stone piers
    { kind: "box", role: "glazing", offset: [-0.26, 0.18, 0.36], size: [0.26, 0.24, 0.03] },
    { kind: "box", role: "accent", offset: [0.02, 0.18, 0.36], size: [0.16, 0.28, 0.03] },
    { kind: "box", role: "glazing", offset: [0.28, 0.18, 0.36], size: [0.26, 0.24, 0.03] },
    // Projecting central decorative gable pediment
    { kind: "box", role: "wall", offset: [0, 1.02, 0.30], size: [0.34, 0.20, 0.12] },
    { kind: "gable", role: "roof", offset: [0, 1.15, 0.30], size: [0.16, 0.14, 0.38], yaw: Math.PI / 2 },
    { kind: "hip", role: "roof", offset: [0, 1.12, 0], size: [1.04, 0.32, 0.78] },
  ];
  addStructuralFrame(arcadeRow, 0, 0, 0, 0.96, 0.96, 0.70, { beltY: 0.34 });
  addWindowRow(arcadeRow, { cx: 0, y: 0.52, cz: 0, span: 0.80, halfDepth: 0.35, count: 4, winW: 0.085, winH: 0.17, axis: "z", shutters: true, litIndex: 2 });
  addWindowRow(arcadeRow, { cx: 0, y: 0.80, cz: 0, span: 0.80, halfDepth: 0.35, count: 4, winW: 0.085, winH: 0.16, axis: "z", shutters: true, litIndex: 0 });
  addWindowRow(arcadeRow, { cx: 0, y: 0.62, cz: 0, span: 0.50, halfDepth: 0.48, count: 2, winW: 0.085, winH: 0.17, axis: "x", shutters: true });
  addChimney(arcadeRow, -0.32, 1.16, -0.14, 0.26);

  // 6. Terracotta Civic Villa with Side Loggia & Paired Chimneys
  const villa: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.12, 0.44, -0.04], size: [0.74, 0.88, 0.64] },
    { kind: "box", role: "wall", offset: [0.34, 0.30, 0.06], size: [0.28, 0.60, 0.50] },
    // Loggia terrace balustrade
    { kind: "box", role: "trim", offset: [0.34, 0.64, 0.06], size: [0.32, 0.08, 0.54] },
    { kind: "hip", role: "roof", offset: [-0.12, 1.02, -0.04], size: [0.84, 0.28, 0.74] },
    { kind: "box", role: "accent", offset: [-0.12, 0.18, 0.29], size: [0.16, 0.28, 0.03] },
  ];
  addStructuralFrame(villa, -0.12, 0, -0.04, 0.74, 0.88, 0.64, { beltY: 0.44 });
  addStructuralFrame(villa, 0.34, 0, 0.06, 0.28, 0.60, 0.50);
  addWindowRow(villa, { cx: -0.12, y: 0.66, cz: -0.04, span: 0.60, halfDepth: 0.32, count: 3, winW: 0.08, winH: 0.18, axis: "z", shutters: true, litIndex: 1 });
  addWindowRow(villa, { cx: -0.12, y: 0.26, cz: -0.04, span: 0.60, halfDepth: 0.32, count: 2, winW: 0.09, winH: 0.16, axis: "z", sides: [-1], shutters: true });
  addWindowRow(villa, { cx: 0.34, y: 0.34, cz: 0.06, span: 0.36, halfDepth: 0.14, count: 2, winW: 0.09, winH: 0.18, axis: "x", sides: [1], litIndex: 0 });
  addChimney(villa, -0.34, 1.04, -0.18, 0.28);
  addChimney(villa, 0.10, 1.04, -0.18, 0.28);

  return [
    {
      id: "civic-u-courtyard-hall",
      label: "U-Shaped Neoclassical Civic Hall with Columned Portico",
      environments: ["civic"],
      footprint: "u-shape",
      roofProfile: "civic-pediment",
      modularAssetId: "unity-pack-01-civic-facade",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: uHall,
    },
    {
      id: "civic-mansard-palazzo",
      label: "L-Shaped Mansard Corner Palazzo with Dormers",
      environments: ["civic"],
      footprint: "l-shape",
      roofProfile: "mansard",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: mansard,
    },
    {
      id: "civic-stepped-ministry",
      label: "Stepped Civic Ministry with Clock Tower & Spire",
      environments: ["civic"],
      footprint: "stepped",
      roofProfile: "clock-spire",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: clockTower,
    },
    {
      id: "civic-rotunda-library",
      label: "Domed Rotunda Library & Gallery Pavilion",
      environments: ["civic"],
      footprint: "rotunda",
      roofProfile: "domed",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: rotunda,
    },
    {
      id: "civic-arcade-rowhouse",
      label: "European Merchant Arcade Rowhouse Block",
      environments: ["civic"],
      footprint: "gable-wing",
      roofProfile: "hipped",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: arcadeRow,
    },
    {
      id: "civic-terrace-villa",
      label: "Terracotta Civic Villa with Side Loggia",
      environments: ["civic"],
      footprint: "terraced",
      roofProfile: "hipped",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: villa,
    },
  ];
}

function buildMetroArchetypes(): HorizonBuildingArchetypeSpec[] {
  // 1. Three-Tier Stepped Setback Commercial Tower with Curtain Wall & Spires
  const steppedTower: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.14, 0], size: [0.98, 0.28, 0.90] },
    { kind: "box", role: "wall", offset: [-0.03, 0.54, -0.02], size: [0.76, 0.54, 0.72] },
    { kind: "box", role: "wall", offset: [0.04, 0.94, -0.04], size: [0.52, 0.30, 0.50] },
    { kind: "box", role: "roof", offset: [0.04, 1.12, -0.04], size: [0.34, 0.12, 0.34] },
    { kind: "cylinder", role: "trim", offset: [0.04, 1.26, -0.04], size: [0.026, 0.24, 0.026] },
    // Podium ledge + entrance canopy
    { kind: "box", role: "trim", offset: [0, 0.29, 0], size: [1.04, 0.04, 0.96] },
    { kind: "box", role: "trim", offset: [0, 0.16, 0.50], size: [0.46, 0.03, 0.14] },
  ];
  addMetroCurtainWall(steppedTower, 0, 0.02, 0, 0.98, 0.24, 0.90, 1, { litFloor: 0 });
  addMetroCurtainWall(steppedTower, -0.03, 0.28, -0.02, 0.76, 0.54, 0.72, 4, { ribs: true, litFloor: 2 });
  addMetroCurtainWall(steppedTower, 0.04, 0.80, -0.04, 0.52, 0.28, 0.50, 2, { litFloor: 1 });

  // 2. L-Footprint Brise-Soleil Cantilever Office Block
  const lPodium: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [-0.10, 0.48, -0.14], size: [0.78, 0.96, 0.52] },
    { kind: "box", role: "wall", offset: [0.24, 0.34, 0.20], size: [0.42, 0.68, 0.46] },
    { kind: "box", role: "trim", offset: [-0.14, 0.14, 0.22], size: [0.42, 0.04, 0.20] },
    { kind: "box", role: "roof", offset: [-0.10, 0.99, -0.14], size: [0.82, 0.07, 0.56] },
    { kind: "box", role: "roof", offset: [0.24, 0.71, 0.20], size: [0.46, 0.06, 0.50] },
    // Rooftop glazed sky-lounge box seated solidly into main roof slab
    { kind: "box", role: "glazing", offset: [-0.16, 1.06, -0.16], size: [0.42, 0.14, 0.30] },
    { kind: "box", role: "trim", offset: [-0.16, 1.14, -0.16], size: [0.48, 0.036, 0.36] },
  ];
  addMetroCurtainWall(lPodium, -0.10, 0.04, -0.14, 0.78, 0.90, 0.52, 5, { sunshades: true, litFloor: 3 });
  addMetroCurtainWall(lPodium, 0.24, 0.04, 0.20, 0.42, 0.62, 0.46, 3, { sunshades: true, litFloor: 1 });

  // 3. Twin-Wing Atrium Tower with Skybridge & Sloped Crown
  const twinAtrium: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.18, 0], size: [0.96, 0.36, 0.70] },
    { kind: "box", role: "wall", offset: [-0.30, 0.66, -0.02], size: [0.34, 0.66, 0.64] },
    { kind: "box", role: "wall", offset: [0.30, 0.56, 0.04], size: [0.34, 0.48, 0.60] },
    // Glazed skybridge linking twin towers
    { kind: "box", role: "glazing", offset: [0, 0.64, 0.02], size: [0.28, 0.14, 0.32] },
    { kind: "box", role: "trim", offset: [0, 0.56, 0.02], size: [0.30, 0.03, 0.36] },
    { kind: "box", role: "trim", offset: [0, 0.72, 0.02], size: [0.30, 0.03, 0.36] },
    // Asymmetric sloped mechanical crown + penthouse
    { kind: "shed", role: "roof", offset: [-0.30, 1.07, -0.02], size: [0.36, 0.18, 0.66] },
    { kind: "box", role: "roof", offset: [0.30, 0.84, 0.04], size: [0.24, 0.08, 0.40] },
  ];
  addMetroCurtainWall(twinAtrium, 0, 0.02, 0, 0.96, 0.32, 0.70, 2, { litFloor: 0 });
  addMetroCurtainWall(twinAtrium, -0.30, 0.36, -0.02, 0.34, 0.62, 0.64, 4, { litFloor: 2 });
  addMetroCurtainWall(twinAtrium, 0.30, 0.36, 0.04, 0.34, 0.44, 0.60, 3, { litFloor: 1 });

  // 4. Sculptural Sloped-Crown Crystalline Glass Tower
  const slopedTower: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.14, 0], size: [0.88, 0.28, 0.80] },
    { kind: "box", role: "wall", offset: [0, 0.60, 0], size: [0.72, 0.80, 0.66] },
    // Prominent corner stone blades framing full-height glass
    { kind: "box", role: "trim", offset: [-0.36, 0.52, 0.33], size: [0.09, 1.04, 0.09] },
    { kind: "box", role: "trim", offset: [0.36, 0.52, 0.33], size: [0.09, 1.04, 0.09] },
    { kind: "box", role: "trim", offset: [-0.36, 0.52, -0.33], size: [0.09, 1.04, 0.09] },
    { kind: "box", role: "trim", offset: [0.36, 0.52, -0.33], size: [0.09, 1.04, 0.09] },
    // Dramatic diagonal sloped glass crown seated into shaft top
    { kind: "shed", role: "glazing", offset: [0, 1.09, 0], size: [0.70, 0.24, 0.64] },
    { kind: "shed", role: "roof", offset: [0, 1.105, 0], size: [0.74, 0.24, 0.68] },
    { kind: "box", role: "trim", offset: [0, 0.15, 0.40], size: [0.46, 0.035, 0.16] },
  ];
  addMetroCurtainWall(slopedTower, 0, 0.04, 0, 0.72, 0.94, 0.66, 6, { sunshades: false, litFloor: 2 });

  // 5. Vertical Stone-Ribbed Mid-Rise with Double-Height Retail Base
  const ribbedMidrise: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.13, 0.02], size: [0.94, 0.26, 0.78] },
    { kind: "box", role: "wall", offset: [0, 0.56, 0], size: [0.86, 0.64, 0.70] },
    { kind: "box", role: "trim", offset: [0, 0.90, 0], size: [0.94, 0.06, 0.78] },
    { kind: "box", role: "roof", offset: [0, 0.97, -0.06], size: [0.56, 0.14, 0.46] },
    { kind: "box", role: "glazing", offset: [0, 0.12, 0.38], size: [0.76, 0.20, 0.03] },
    { kind: "box", role: "trim", offset: [0, 0.24, 0.42], size: [0.84, 0.04, 0.12] },
  ];
  addMetroCurtainWall(ribbedMidrise, 0, 0.26, 0, 0.88, 0.60, 0.72, 4, { ribs: true, litFloor: 1 });

  // 6. U-Shaped Terraced Mixed-Use Urban Block with Stepped Rooftop Decks
  const terracedBlock: HorizonGeometryPart[] = [
    { kind: "box", role: "wall", offset: [0, 0.32, -0.14], size: [0.96, 0.64, 0.50] },
    { kind: "box", role: "wall", offset: [-0.34, 0.46, 0.16], size: [0.28, 0.92, 0.44] },
    { kind: "box", role: "wall", offset: [0.34, 0.36, 0.16], size: [0.28, 0.72, 0.44] },
    { kind: "box", role: "roof", offset: [0, 0.66, -0.14], size: [1.00, 0.05, 0.54] },
    { kind: "box", role: "roof", offset: [-0.34, 0.95, 0.16], size: [0.32, 0.07, 0.48] },
    { kind: "box", role: "roof", offset: [0.34, 0.74, 0.16], size: [0.32, 0.06, 0.48] },
  ];
  addMetroCurtainWall(terracedBlock, 0, 0.04, -0.14, 0.96, 0.58, 0.50, 3, { sunshades: true, litFloor: 0 });
  addMetroCurtainWall(terracedBlock, -0.34, 0.04, 0.16, 0.28, 0.86, 0.44, 5, { litFloor: 3 });
  addMetroCurtainWall(terracedBlock, 0.34, 0.04, 0.16, 0.28, 0.66, 0.44, 4, { litFloor: 1 });

  return [
    {
      id: "metro-stepped-setback-tower",
      label: "Three-Tier Stepped Setback Commercial Tower",
      environments: ["metro"],
      footprint: "tower-setback",
      roofProfile: "stepped-crown",
      modularAssetId: "unity-pack-02-metro-tower",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: steppedTower,
    },
    {
      id: "metro-l-podium-block",
      label: "L-Footprint Brise-Soleil Office Block",
      environments: ["metro"],
      footprint: "l-shape",
      roofProfile: "flat-parapet",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: lPodium,
    },
    {
      id: "metro-twin-wing-atrium",
      label: "Twin-Wing Skybridge Atrium Tower",
      environments: ["metro"],
      footprint: "twin-wing",
      roofProfile: "asymmetric-crown",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: twinAtrium,
    },
    {
      id: "metro-sloped-crystalline-tower",
      label: "Sloped-Crown Crystalline Curtain-Wall Tower",
      environments: ["metro"],
      footprint: "asymmetric-crown",
      roofProfile: "asymmetric-shed",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: slopedTower,
    },
    {
      id: "metro-vertical-ribbed-midrise",
      label: "Vertical Stone-Ribbed Commercial Mid-Rise",
      environments: ["metro"],
      footprint: "stepped",
      roofProfile: "flat-parapet",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: ribbedMidrise,
    },
    {
      id: "metro-terraced-mixed-use",
      label: "U-Shaped Terraced Mixed-Use Urban Block",
      environments: ["metro"],
      footprint: "u-shape",
      roofProfile: "stepped-crown",
      lodRetention: DEFAULT_LOD_RETENTION,
      parts: terracedBlock,
    },
  ];
}

export const DEFAULT_HORIZON_ARCHETYPES: readonly HorizonBuildingArchetypeSpec[] = [
  ...buildRuralArchetypes(),
  ...buildMachiyaArchetypes(),
  ...buildCivicArchetypes(),
  ...buildMetroArchetypes(),
];

/**
 * Extensible registry for horizon and mid-distance modular building archetypes.
 * Allows independent environment art passes (Rural, Machiya, Civic, Metro) to
 * register custom multi-part silhouettes or bind imported Unity `.glb` asset IDs
 * without rewriting `WorldHorizonKit.tsx`.
 */
export class HorizonArchetypeRegistry {
  private readonly specs = new Map<string, HorizonBuildingArchetypeSpec>();

  constructor(initial: readonly HorizonBuildingArchetypeSpec[] = DEFAULT_HORIZON_ARCHETYPES) {
    for (const spec of initial) {
      this.specs.set(spec.id, spec);
    }
  }

  register(spec: HorizonBuildingArchetypeSpec): void {
    this.specs.set(spec.id, spec);
  }

  get(id: string): HorizonBuildingArchetypeSpec | undefined {
    return this.specs.get(id);
  }

  listForEnvironment(
    sceneId: ScenePreset["id"],
  ): readonly HorizonBuildingArchetypeSpec[] {
    if (sceneId === "industrial") return [];
    const matches: HorizonBuildingArchetypeSpec[] = [];
    for (const spec of this.specs.values()) {
      if (spec.environments.includes(sceneId)) {
        matches.push(spec);
      }
    }
    return matches;
  }

  /**
   * Binds an existing archetype to a `ModularAssetRegistry` asset ID so future
   * `.glb` art packages can seamlessly override procedural fallback silhouettes.
   */
  bindModularAsset(
    archetypeId: string,
    modularAssetId: string,
    modularRegistry: ModularAssetRegistry = sharedModularAssetRegistry,
  ): { bound: boolean; hasRegisteredModularAsset: boolean } {
    const existing = this.specs.get(archetypeId);
    if (!existing) {
      return { bound: false, hasRegisteredModularAsset: false };
    }
    this.specs.set(archetypeId, { ...existing, modularAssetId });
    return {
      bound: true,
      hasRegisteredModularAsset: Boolean(modularRegistry.get(modularAssetId)),
    };
  }
}

export const sharedHorizonArchetypeRegistry = new HorizonArchetypeRegistry();
