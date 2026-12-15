// Renderer-independent linear RGB for vertex-color planning and headless tests.
class Color {
  r:number; g:number; b:number;
  constructor(hex:string){const n=parseInt(hex.slice(1),16);const linear=(v:number)=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);};this.r=linear(n>>16&255);this.g=linear(n>>8&255);this.b=linear(n&255);}
  clone(){const c=new Color('#000000');c.r=this.r;c.g=this.g;c.b=this.b;return c;}
  lerp(c:Color,t:number){this.r+=(c.r-this.r)*t;this.g+=(c.g-this.g)*t;this.b+=(c.b-this.b)*t;return this;}
  multiplyScalar(t:number){this.r*=t;this.g*=t;this.b*=t;return this;}
}
import type {
  BuildingPartSpec, EnvironmentLayout, EnvironmentProp, EnvironmentSurface,
  FootprintXZ, Vec3,
} from "@/lib/destruction";
import { footprintXZ, RIG_FOOTPRINTS } from "@/lib/destruction";
import { RURAL, ruralHash, ruralUnit, type RuralQuality } from "./config";

export type RuralRibbon = {
  id: string;
  kind: "track" | "shoulder" | "rut";
  /** World-space, nonindexed triangles, all wound toward +Y. */
  vertices: number[];
  /** Optional world-scaled UVs aligned 1:1 with vertices. */
  uvs?: number[];
  /** Optional per-vertex RGB colors aligned 1:1 with vertices. */
  colors?: number[];
  color: string;
  sourceSurfaceId: string;
};
export type RuralCrop = {
  sourceFieldId: string;
  variant: "grain" | "sprout" | "straw";
  position: Vec3;
  height: number;
  yaw: number;
};
export type RuralPlot = {
  id: string;
  sourceFieldId: string;
  position: Vec3;
  scale: Vec3;
  rotation: number;
  color: string;
  /** Original in-bounds ground polygon, triangles with upward-facing normals. */
  vertices: number[];
};
export type RuralFence = {
  id: string;
  position: Vec3;
  rotation: number;
  width: number;
  height: number;
  postCount: number;
};
export type RuralRidge = {
  id: string;
  /** Double-sided front/back vertical ridge mesh. */
  vertices: number[];
  color: string;
  sourceMountainId: string;
};
export type RuralGroundDetail = {
  id: string;
  kind: "shrub" | "stone";
  position: Vec3;
  scale: Vec3;
  yaw: number;
};
export type RuralAccent = {
  anchorId: string;
  localPosition: Vec3;
  scale: Vec3;
  material: "timber" | "roof" | "stone";
  color?: string;
};
export type RuralArt = {
  ribbons: RuralRibbon[];
  plots: RuralPlot[];
  crops: RuralCrop[];
  fences: RuralFence[];
  ridges: RuralRidge[];
  terrainDetails: RuralGroundDetail[];
  /** Used ONLY to filter the legacy visual renderer during later integration. */
  replacedSurfaceIds: string[];
  replacedPropIds: string[];
};

type Rect = FootprintXZ;
const TAU = Math.PI * 2;
const round = (n: number): number => Math.round(n * 1e5) / 1e5;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

function intersectWithPadding(rect: Rect, x: number, z: number, padding = 0): boolean {
  return x >= rect.minX - padding && x <= rect.maxX + padding &&
    z >= rect.minZ - padding && z <= rect.maxZ + padding;
}

export function ruralExclusions(
  layout: EnvironmentLayout,
  parts: readonly BuildingPartSpec[],
): Rect[] {
  const obstructions: Rect[] = [];
  if (parts.length) {
    const hero = parts.reduce<Rect>((r, part) => {
      const box = footprintXZ(part.position, part.scale, part.rotation[1]);
      return { minX: Math.min(r.minX, box.minX), maxX: Math.max(r.maxX, box.maxX),
        minZ: Math.min(r.minZ, box.minZ), maxZ: Math.max(r.maxZ, box.maxZ) };
    }, { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
    obstructions.push({
      minX: hero.minX - RURAL.safe.heroBuffer, maxX: hero.maxX + RURAL.safe.heroBuffer,
      minZ: hero.minZ - RURAL.safe.heroBuffer, maxZ: hero.maxZ + RURAL.safe.heroBuffer,
    });
  }

  for (const prop of layout.props) {
    if (prop.kind === "building") {
      obstructions.push(footprintXZ(prop.position, prop.scale, prop.rotation,
        RURAL.safe.buildingBuffer));
    }
    if (prop.path) {
      const radius = Math.max(prop.scale[0], prop.scale[2]) / 2 +
        (prop.kind === "animal" ? RURAL.safe.animalBuffer : 0.55);
      const lane = prop.kind === "vehicle" ? 0.76 : prop.kind === "animal" ? 0.24 : 0;
      const x = prop.position[0] + (prop.path.axis === "z" ? prop.path.direction * lane : 0);
      const z = prop.position[2] + (prop.path.axis === "x" ? prop.path.direction * lane : 0);
      const distance = prop.path.distance;
      obstructions.push({
        minX: x - radius - (prop.path.axis === "x" ? distance : 0),
        maxX: x + radius + (prop.path.axis === "x" ? distance : 0),
        minZ: z - radius - (prop.path.axis === "z" ? distance : 0),
        maxZ: z + radius + (prop.path.axis === "z" ? distance : 0),
      });
    }
  }

  // Existing parked demolition rig contact footprints; visual detail never blocks them.
  // These points are already defined in the gameplay contract and are not moved here.
  for (const [x, z] of Object.values(RIG_FOOTPRINTS).flat()) {
    const r = RURAL.safe.rigBuffer;
    obstructions.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });
  }
  return obstructions;
}

/** Convert world point to the existing plot's rotated local coordinates. */
export function fieldLocal(field: EnvironmentProp, x: number, z: number): [number, number] {
  const dx = x - field.position[0];
  const dz = z - field.position[2];
  const c = Math.cos(field.rotation), s = Math.sin(field.rotation);
  return [dx * c - dz * s, dx * s + dz * c];
}

function fieldWorld(field: EnvironmentProp, x: number, z: number): [number, number] {
  const c = Math.cos(field.rotation), s = Math.sin(field.rotation);
  return [round(field.position[0] + x * c + z * s),
    round(field.position[2] - x * s + z * c)];
}

/** Inset eight-corner plot boundary: gentle irregularity, never outside its allocated area. */
function fieldTopVertices(field: EnvironmentProp, seed: number): number[] {
  const w = field.scale[0] / 2 - 0.1;
  const d = field.scale[2] / 2 - 0.1;
  const corners: Point[] = [
    [-w, -d], [0, -d], [w, -d], [w, 0],
    [w, d], [0, d], [-w, d], [-w, 0],
  ];
  const rim = corners.map(([x,z], index): Vec3 => {
    const id = `${field.id}:edge:${index}`;
    const offsetX = (ruralUnit(seed, `${id}:x`) - 0.5) * 0.16;
    const offsetZ = (ruralUnit(seed, `${id}:z`) - 0.5) * 0.16;
    const [wx,wz] = fieldWorld(field,
      clamp(x + offsetX, -field.scale[0]/2+0.02, field.scale[0]/2-0.02),
      clamp(z + offsetZ, -field.scale[2]/2+0.02, field.scale[2]/2-0.02));
    return [wx, 0.042, wz];
  });
  const center: Vec3 = [round(field.position[0]), 0.042, round(field.position[2])];
  const vertices: number[] = [];
  // Perimeter advances counterclockwise in XZ; reverse to face +Y.
  for (let i = 0; i < rim.length; i += 1) {
    vertices.push(...center, ...rim[(i+1)%rim.length], ...rim[i]);
  }
  return vertices;
}

export function isCropClear(
  field: EnvironmentProp, x: number, z: number, exclusions: readonly Rect[],
): boolean {
  const [lx, lz] = fieldLocal(field, x, z);
  const edge = RURAL.safe.cropInset;
  // Four baseline plots overlap the four subsidiary "path" rectangles.
  // Subdivide each: a narrow central service track and planted shoulders.
  if (Math.abs(lx) >= field.scale[0] / 2 - edge ||
      Math.abs(lz) >= field.scale[2] / 2 - edge ||
      Math.abs(lx) < RURAL.safe.sideTrackWidth / 2 + 0.4) return false;
  return !exclusions.some(box => intersectWithPadding(box, x, z, 0.09));
}

type Point = readonly [number, number];
function addQuad(vertices: number[], a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
  // b-a is the "right" vector, c-a is along the path. Cross = +Y.
  vertices.push(...a, ...b, ...c, ...b, ...d, ...c);
}

function addQuadAttrs(
  uvs: number[],
  colors: number[],
  uvA: Point,
  uvB: Point,
  uvC: Point,
  uvD: Point,
  cA: Color,
  cB: Color,
  cC: Color,
  cD: Color,
) {
  uvs.push(uvA[0], uvA[1], uvB[0], uvB[1], uvC[0], uvC[1]);
  uvs.push(uvB[0], uvB[1], uvD[0], uvD[1], uvC[0], uvC[1]);
  colors.push(cA.r, cA.g, cA.b, cB.r, cB.g, cB.b, cC.r, cC.g, cC.b);
  colors.push(cB.r, cB.g, cB.b, cD.r, cD.g, cD.b, cC.r, cC.g, cC.b);
}

const RURAL_COLORS = {
  grassBlend: new Color(RURAL.palette.grassBlend),
  trackEdge: new Color(RURAL.palette.trackEdge),
  trackGravel: new Color(RURAL.palette.trackGravel),
  track: new Color(RURAL.palette.track),
  trackCrown: new Color(RURAL.palette.trackCrown),
  wheelRut: new Color(RURAL.palette.wheelRut),
  wheelRutDeep: new Color(RURAL.palette.wheelRutDeep),
};

function ribbonVertexColor(
  kind: RuralRibbon["kind"],
  frac: number,
  t: number,
  seed: number,
  id: string,
): Color {
  const phase = ruralUnit(seed, `${id}:phase`) * TAU;
  const wear = 0.5 + 0.5 * Math.sin(t * TAU * 2.5 + phase) * 0.65 +
    0.5 * Math.cos(t * TAU * 6.0 - phase * 0.7) * 0.35;
  const edgeMix = Math.abs(frac - 0.5) * 2; // 0 at center, 1 at edge

  if (kind === "shoulder") {
    const gravelCore = RURAL_COLORS.trackGravel.clone().lerp(RURAL_COLORS.trackEdge, wear * 0.6);
    const blend = Math.pow(edgeMix, 1.35);
    return gravelCore.lerp(RURAL_COLORS.grassBlend, clamp(blend * 0.92, 0, 1));
  }
  if (kind === "rut") {
    const rim = RURAL_COLORS.wheelRut.clone().lerp(RURAL_COLORS.track, 0.32);
    const trough = RURAL_COLORS.wheelRutDeep.clone().multiplyScalar(0.92 + wear * 0.14);
    const centerWeight = 1 - Math.pow(edgeMix, 1.4);
    return rim.lerp(trough, clamp(centerWeight * (0.72 + wear * 0.25), 0, 1));
  }
  // Track: warm crown center transitioning to gravel-earth edges.
  const crown = RURAL_COLORS.track.clone().lerp(RURAL_COLORS.trackCrown, 0.45 + wear * 0.35);
  const rim = RURAL_COLORS.trackEdge.clone().lerp(RURAL_COLORS.trackGravel, 0.38);
  return crown.lerp(rim, Math.pow(edgeMix, 1.55) * 0.85);
}

function ribbonVerticalOffset(kind: RuralRibbon["kind"], frac: number): number {
  const edge = Math.abs(frac - 0.5) * 2;
  if (kind === "shoulder") return -edge * edge * 0.007;
  if (kind === "track") return -edge * edge * 0.004;
  return -(1 - edge * edge) * 0.0025;
}

const RIBBON_CROSS_STOPS = [0, 0.18, 0.5, 0.82, 1] as const;

function ribbonFor(
  surface: EnvironmentSurface,
  id: string,
  kind: RuralRibbon["kind"],
  width: number,
  lateral: number,
  yLift: number,
  samples: number,
  seed: number,
  useActorAxis: boolean,
): RuralRibbon {
  const alongX = surface.scale[0] >= surface.scale[2];
  const length = alongX ? surface.scale[0] : surface.scale[2];
  const yaw = useActorAxis ? 0 : surface.rotation;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const normal: Point = alongX ? [s, c] : [-c, s];
  const rows: { pos: Vec3; uv: Point; color: Color }[][] = [];
  const side = ruralUnit(seed, id) >= 0.5 ? 1 : -1;
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const travel = (t - 0.5) * length;
    const bend = useActorAxis ? 0 : side * 0.1 * Math.sin(Math.PI * t) *
      Math.sin(TAU * t + ruralUnit(seed, `${id}-bend`) * Math.PI);
    const u = alongX ? travel : bend;
    const v = alongX ? bend : travel;
    const px = surface.position[0] + u * c + v * s;
    const pz = surface.position[2] - u * s + v * c;
    const baseY = Math.max(surface.position[1] + surface.scale[1] / 2, useActorAxis ? 0.044 : 0.058) + yLift;
    const row: { pos: Vec3; uv: Point; color: Color }[] = [];
    for (const frac of RIBBON_CROSS_STOPS) {
      const offset = lateral + (frac - 0.5) * width;
      const vx = round(px + normal[0] * offset);
      const vz = round(pz + normal[1] * offset);
      const vy = round(baseY + ribbonVerticalOffset(kind, frac));
      row.push({
        pos: [vx, vy, vz],
        uv: [vx * 0.28, vz * 0.28],
        color: ribbonVertexColor(kind, frac, t, seed, id),
      });
    }
    rows.push(row);
  }
  const vertices: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < samples; i += 1) {
    const r0 = rows[i];
    const r1 = rows[i + 1];
    for (let k = 0; k < RIBBON_CROSS_STOPS.length - 1; k += 1) {
      const a = r0[k], b = r0[k + 1], d = r1[k + 1], e = r1[k];
      addQuad(vertices, a.pos, b.pos, e.pos, d.pos);
      addQuadAttrs(uvs, colors, a.uv, b.uv, e.uv, d.uv, a.color, b.color, e.color, d.color);
    }
  }
  return {
    id, kind, sourceSurfaceId: surface.id, vertices, uvs, colors,
    color: kind === "shoulder" ? RURAL.palette.trackEdge
      : kind === "rut" ? RURAL.palette.wheelRut : RURAL.palette.track,
  };
}

/**
 * Generates original, non-physical art strictly from the post-spread Rural layout.
 * No calls to createEnvironment(), no mutation of props/paths/structural IDs.
 */
export function planRuralArt(
  layout: EnvironmentLayout,
  seed: number,
  quality: RuralQuality,
  parts: readonly BuildingPartSpec[],
): RuralArt {
  const paths = layout.surfaces.filter(s => s.kind === "path");
  const fields = layout.props.filter(p => p.kind === "field");
  const fences = layout.props.filter(p => p.kind === "fence");
  const mountains = layout.props.filter(p => p.kind === "mountain");
  const exclusions = ruralExclusions(layout, parts);
  const ribbons: RuralRibbon[] = [];
  for (const surface of paths) {
    const main = surface.scale[0] > surface.scale[2] * 2.4;
    const width = main ? surface.scale[2] : RURAL.safe.sideTrackWidth;
    const n = main ? Math.max(RURAL.pathSamples[quality], 36) : RURAL.pathSamples[quality];
    ribbons.push(ribbonFor(surface, `${surface.id}:shoulder`, "shoulder",
      width + (main ? 0.18 : 0.34), 0, 0.014, n, seed, main));
    ribbons.push(ribbonFor(surface, `${surface.id}:track`, "track",
      width, 0, 0.028, n, seed, main));
    for (const side of [-1, 1]) {
      ribbons.push(ribbonFor(surface, `${surface.id}:rut:${side}`, "rut",
        main ? 0.18 : 0.10, side * width * 0.28, 0.038, n, seed, main));
      if (!main) ribbons.push(ribbonFor(surface, `${surface.id}:swale:${side}`, "rut", .16, side * .94, .020, n, seed, main));
    }
  }
  const plots: RuralPlot[] = [];
  const crops: RuralCrop[] = [];
  const cap = RURAL.crops[quality];
  const perField = Math.max(1, Math.floor(cap / Math.max(1, fields.length)));
  for (let k = 0; k < fields.length; k += 1) {
    const field = fields[k];
    const variant = ruralHash(seed, field.id) % 4;
    const colors = [RURAL.palette.freshSoil, RURAL.palette.soil,
      RURAL.palette.straw, RURAL.palette.soil];
    plots.push({ id: `${field.id}:plot`, sourceFieldId: field.id,
      position: [field.position[0], 0.049, field.position[2]],
      scale: [field.scale[0], 0.045, field.scale[2]], rotation: field.rotation,
      color: colors[variant], vertices: fieldTopVertices(field, seed) });
    const step = RURAL.cropStep[quality];
    const candidates: RuralCrop[] = [];
    for (let x = -field.scale[0] / 2 + 0.34; x < field.scale[0] / 2 - 0.31; x += step) {
      for (let z = -field.scale[2] / 2 + 0.37; z < field.scale[2] / 2 - 0.34; z += step) {
        const id = `${field.id}:${round(x)}:${round(z)}`;
        const xx = x + (ruralUnit(seed, `${id}:x`) - 0.5) * 0.12;
        const zz = z + (ruralUnit(seed, `${id}:z`) - 0.5) * 0.12;
        const [wx, wz] = fieldWorld(field, xx, zz);
        if (!isCropClear(field, wx, wz, exclusions)) continue;
        const cropVariant = variant === 0 ? "sprout" :
          variant === 2 ? "straw" : "grain";
        candidates.push({
          sourceFieldId: field.id, position: [wx, 0.075, wz],
          variant: cropVariant,
          height: round((cropVariant === "sprout" ? 0.27 : cropVariant === "straw" ? 0.20 : 0.52) *
            (0.83 + ruralUnit(seed, `${id}:height`) * 0.35)),
          yaw: round(ruralUnit(seed, `${id}:yaw`) * TAU),
        });
      }
    }
    // Stable distribution if a future quality tier produces more points than its budget.
    const every = Math.max(1, Math.ceil(candidates.length / perField));
    for (let i = 0; i < candidates.length && crops.length < cap; i += every) {
      // Per-field limit, not merely the total budget.
      if (Math.floor(i / every) >= perField) break;
      crops.push(candidates[i]);
    }
  }
  const fenceSpecs: RuralFence[] = fences.map(p => ({
    id: p.id, position: [p.position[0], 0, p.position[2]],
    rotation: p.rotation, width: p.scale[0], height: p.scale[1],
    postCount: clamp(Math.round(p.scale[0] / 1.25) + 1, 3, 8),
  }));
  const ridges: RuralRidge[] = mountains.map((mountain, index) => {
    const vertices: number[] = [];
    const left = mountain.position[0] - mountain.scale[0] / 2;
    const count = quality === "low" ? 4 : quality === "medium" ? 6 : 8;
    const height = mountain.scale[1] * 0.8;
    const line: Vec3[] = [];
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const taper = Math.max(0, 1 - Math.abs(t - 0.5) * 1.6);
      const small = 0.18 * Math.sin((i + index) * 2.2);
      line.push([round(left + mountain.scale[0] * t),
        round(Math.max(0.25, height * (0.32 + 0.48 * taper + small))),
        round(mountain.position[2] - index % 2 * 0.36)]);
    }
    for (let i = 0; i < count; i += 1) {
      const a: Vec3 = [line[i][0], 0.01, line[i][2]];
      const b: Vec3 = [line[i + 1][0], 0.01, line[i + 1][2]];
      vertices.push(...a, ...line[i], ...line[i + 1], ...a, ...line[i + 1], ...b);
    }
    return {
      id: `${mountain.id}:ridge`, sourceMountainId: mountain.id,
      color: index % 2 ? RURAL.palette.ridgeFar : RURAL.palette.ridgeNear,
      vertices,
    };
  });
  // Small grass/stone clusters at the EXISTING mountain backdrops.
  // They never introduce obstacles, modify terrain colliders, or occupy tracks.
  const terrainDetails: RuralGroundDetail[] = [];
  const perMountain = Math.floor(RURAL.terrainDetailBudget[quality] /
    Math.max(1, mountains.length));
  for (const mountain of mountains) {
    for (let i = 0; i < perMountain; i += 1) {
      const id = `${mountain.id}:detail:${i}`;
      const x = round(mountain.position[0] +
        (ruralUnit(seed, `${id}:x`) - 0.5) * mountain.scale[0] * 0.85);
      const z = round(mountain.position[2] + mountain.scale[2] * 0.5 +
        (ruralUnit(seed, `${id}:z`) - 0.5) * 1.25);
      if (exclusions.some(r => intersectWithPadding(r, x, z, 0.25))) continue;
      const kind = i % 4 === 0 ? "stone" : "shrub";
      const size = round(0.28 + ruralUnit(seed, `${id}:size`) * 0.32);
      terrainDetails.push({
        id, kind, position: [x, size * 0.35, z],
        scale: [size, size * (kind === "stone" ? 0.36 : 0.7), size * 0.80],
        yaw: round(ruralUnit(seed, `${id}:yaw`) * TAU),
      });
    }
  }
  return {
    ribbons, plots, crops, fences: fenceSpecs, ridges, terrainDetails,
    replacedSurfaceIds: paths.map(path => path.id),
    replacedPropIds: [...fields, ...fences, ...mountains].map(p => p.id),
  };
}

/** Static validation of generated crop locations and replacement identities. */
export function ruralArtIssues(
  art: RuralArt,
  layout: EnvironmentLayout,
  parts: readonly BuildingPartSpec[],
): string[] {
  const issues: string[] = [];
  const excluded = ruralExclusions(layout, parts);
  for (const surface of layout.surfaces) {
    if (surface.kind === "path" && surface.scale[0] > surface.scale[2] * 2.4 &&
        surface.scale[2] < RURAL.safe.mainActorLaneWidth) {
      issues.push(`main-track-too-narrow:${surface.id}`);
    }
  }
  const fields = new Map(layout.props.filter(p => p.kind === "field").map(p => [p.id, p]));
  for (const plot of art.plots) {
    if (plot.vertices.some(v => !Number.isFinite(v))) issues.push(`nonfinite-plot:${plot.id}`);
    for (let i = 0; i < plot.vertices.length; i += 9) {
      const v = plot.vertices;
      const ax = v[i+3]-v[i], az=v[i+5]-v[i+2];
      const bx = v[i+6]-v[i], bz=v[i+8]-v[i+2];
      if (az*bx-ax*bz <= 0) issues.push(`wrong-plot-winding:${plot.id}`);
    }
  }
  for (const crop of art.crops) {
    const field = fields.get(crop.sourceFieldId);
    if (!field || !isCropClear(field, crop.position[0], crop.position[2], excluded)) {
      issues.push(`crop-outside-safe-area:${crop.sourceFieldId}`);
    }
  }
  for (const ribbon of art.ribbons) {
    if (ribbon.vertices.some(v => !Number.isFinite(v))) issues.push(`nonfinite:${ribbon.id}`);
    for (let j = 0; j < ribbon.vertices.length; j += 9) {
      const v = ribbon.vertices;
      const ax = v[j + 3] - v[j], az = v[j + 5] - v[j + 2];
      const bx = v[j + 6] - v[j], bz = v[j + 8] - v[j + 2];
      if (az * bx - ax * bz <= 0) issues.push(`wrong-winding:${ribbon.id}`);
    }
  }
  for (const detail of art.terrainDetails) {
    if (detail.position.some(n => !Number.isFinite(n)) ||
        excluded.some(box => intersectWithPadding(box,
          detail.position[0], detail.position[2], 0.25))) {
      issues.push(`unsafe-terrain-detail:${detail.id}`);
    }
  }
  if (new Set(art.replacedPropIds).size !== art.replacedPropIds.length) {
    issues.push("duplicate-replacement-prop");
  }
  return issues;
}

/** A farm building's meshes must stay within its already-reserved frontage plot. */
export function ruralBuildingVariant(prop: EnvironmentProp, seed = RURAL.seed):
  "barn" | "shed" | "farmhouse" {
  // A fixed salt gives the existing two frontage lots a barn plus a shed;
  // the destructible hero farmhouse supplies the third silhouette.
  const index = ruralHash(seed + 29, prop.id) % 3;
  return index === 0 ? "barn" : index === 1 ? "shed" : "farmhouse";
}

/**
 * Decoration remains visual-only: hide any anchor that has fractured, even
 * partially. Reset clears both maps and reinstates original accents.
 */
export function ruralHeroAccents(
  parts: readonly BuildingPartSpec[],
  fractures: Readonly<Record<string, unknown>>,
  revisions: Readonly<Record<string, number>>,
  quality: RuralQuality,
): RuralAccent[] {
  const accents: RuralAccent[] = [];
  const add=(part:BuildingPartSpec,localPosition:Vec3,scale:Vec3,material:RuralAccent['material'],color?:string)=>
    accents.push({anchorId:part.id,localPosition,scale,material,color});
  for (const part of parts) {
    if (fractures[part.id] || (revisions[part.id] ?? 0) > 0) continue;
    const [w,h,d]=part.scale;
    const isNew=part.id.startsWith('homestead-v14-');
    if(part.kind==='roof'){
      const rows=quality==='low'?4:quality==='medium'?7:quality==='high'?9:12;
      const cols=quality==='low'?1:quality==='medium'?3:quality==='high'?4:5;
      for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
        const x=-w/2+(col+.5)*w/cols,z=-d/2+(row+.5)*d/rows;
        const shade=ruralUnit(RURAL.seed,`${part.id}:${row}:${col}`);
        add(part,[x,h/2+.012,z],[w/cols*.91,.035,d/rows*.84],'roof',shade<.3?'#85523d':shade>.75?'#ad7555':'#986248');
      }
      add(part,[0,0,part.position[2]>=0?d/2:-d/2],[w,.13,.075],'timber','#74523d');
    }else if(part.kind==='window'){
      const side=part.position[2]>=0?1:-1,z=side*(d/2+.035);
      for(const x of [-w/2,w/2,0])add(part,[x,0,z],[.075,h+.10,.075],'timber','#5c4938');
      for(const y of [-h/2,0,h/2])add(part,[0,y,z],[w+.08,.07,.075],'timber','#6b5741');
      add(part,[0,-h/2-.045,z],[w+.24,.11,.19],'timber','#775b42');
      for(const sign of [-1,1]){
        const x=sign*(w/2+.16);
        add(part,[x,0,z+side*.025],[.25,h*.94,.07],'timber','#627359');
        if(quality!=='low')for(let k=0;k<4;k++)add(part,[x,-h*.35+k*h*.23,z+side*.065],[.22,.035,.035],'timber','#435840');
      }
    }else if(part.kind==='wall'&&part.material==='wood'){
      // Only attached to actual infill, never crossing another structural bay.
      const side=part.position[2]>=0?1:-1;
      if(w>d&&w>.55&&Math.abs(part.position[2])>2.9){
        const n=Math.min(7,Math.max(2,Math.floor(h/.32)));
        for(let k=1;k<n;k++)add(part,[0,-h/2+k*h/n,side*(d/2+.009)],[w*.94,.027,.022],'timber','#b39b7d');
      }else if(d>w&&d>.6&&Math.abs(part.position[0]-3.2)>4.5){
        const sign=part.position[0]>3.2?1:-1,n=Math.min(7,Math.max(2,Math.floor(h/.32)));
        for(let k=1;k<n;k++)add(part,[sign*(w/2+.009),-h/2+k*h/n,0],[.022,.027,d*.94],'timber','#b39b7d');
      }
    }else if(part.kind==='door'){
      const z=isNew?d/2+.024:(part.position[2]>=0?1:-1)*(d/2+.024);
      for(let i=1;i<5;i++)add(part,[-w/2+i*w/5,0,z],[.025,h*.93,.025],'timber','#354936');
      add(part,[w*.35,-h*.04,z+.04],[.08,.09,.09],'timber','#b29b63');
    }else if(part.kind==='foundation'&&w>.5&&d>.3){
      const alongX=w>=d, length=alongX?w:d, n=Math.min(10,Math.max(1,Math.floor(length/.55)));
      for(let i=0;i<n;i++){
        const t=-length/2+(i+.5)*length/n;
        const color=i%3===0?'#a89c86':i%3===1?'#80796d':'#968b78';
        if(alongX) add(part,[t,0,d/2+.008],[length/n*.91,h*.67,.025],'stone',color);
        else add(part,[w/2+.008,0,t],[.025,h*.67,length/n*.91],'stone',color);
      }
    }
  }
  return accents;
}
