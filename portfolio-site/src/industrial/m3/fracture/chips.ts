import type { FractureCell, FractureMaterial, LocalPoint } from "./types";
import { area2, clamp, hash } from "./math";

/** A stable, material-dependent cut on one face of a cell; independent of Three/React. */
export interface ChipProfile {
  contour: LocalPoint[];
  depth: number;
  through: boolean;
  area: number;
}

export function isBrittleMaterial(material: FractureMaterial): boolean {
  return material === "brick" || material === "concrete" ||
    material === "reinforced-concrete" || material === "stone" ||
    material === "plaster" || material === "tile";
}

const toughness: Record<FractureMaterial, number> = {
  brick: 0.78, concrete: 0.76, "reinforced-concrete": 0.66,
  steel: 0.68, glass: 1.0, plaster: 0.88,
  wood: 0.86, stone: 0.72, tile: 0.86,
};
const perforate: Record<FractureMaterial, number> = {
  brick: 0.72, concrete: 0.78, "reinforced-concrete": 0.84,
  steel: 0.95, glass: 0.62, plaster: 0.70,
  wood: 0.86, stone: 0.80, tile: 0.72,
};

/** The first scar stays anchored: later hits deepen/enlarge it rather than filling old damage. */
export function createScar(
  cell: FractureCell, impact: LocalPoint, direction: LocalPoint,
  material: FractureMaterial, seed: number,
): NonNullable<FractureCell["scar"]> {
  const minX = Math.min(...cell.polygon.map(p => p[0]));
  const maxX = Math.max(...cell.polygon.map(p => p[0]));
  const minY = Math.min(...cell.polygon.map(p => p[1]));
  const maxY = Math.max(...cell.polygon.map(p => p[1]));
  // Brittle masonry fractures skew toward the struck side/corner rather than
  // centering a symmetrical dimple inside every lattice cell.
  const mix = isBrittleMaterial(material) ? 0.58 : 0.43;
  const center: LocalPoint = [
    cell.center[0] * (1 - mix) + clamp(impact[0], minX, maxX) * mix,
    cell.center[1] * (1 - mix) + clamp(impact[1], minY, maxY) * mix,
  ];
  // The shared grid can be mildly concave. Pull back inside the polygon if needed.
  for (let tries = 0; tries < 16 && !inside(center, cell.polygon); tries++) {
    center[0] = (center[0] + cell.center[0]) * 0.5;
    center[1] = (center[1] + cell.center[1]) * 0.5;
  }
  const heading = Math.hypot(...direction) < 1e-6
    ? hash(`${seed}:${cell.id}:heading`) * Math.PI * 2
    : Math.atan2(direction[1], direction[0]);
  return { center, heading, material, seed };
}

function rayDistance(origin: LocalPoint, dir: LocalPoint, polygon: readonly LocalPoint[]): number {
  let nearest = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const ox = a[0] - origin[0], oy = a[1] - origin[1];
    const cross = dir[0] * ey - dir[1] * ex;
    if (Math.abs(cross) < 1e-10) continue;
    const t = (ox * ey - oy * ex) / cross;
    const u = (ox * dir[1] - oy * dir[0]) / cross;
    if (t > 1e-8 && u >= -1e-8 && u <= 1 + 1e-8) nearest = Math.min(nearest, t);
  }
  return nearest;
}
function inside(point: LocalPoint, polygon: readonly LocalPoint[]): boolean {
  let yes = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[1] > point[1]) !== (b[1] > point[1]) &&
      point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) yes = !yes;
  }
  return yes;
}
/** True if interior chord crosses a lattice boundary (not just its midpoint). */
function crossesSeam(a: LocalPoint, b: LocalPoint, polygon: readonly LocalPoint[]): boolean {
  const cross = (p: LocalPoint, q: LocalPoint, r: LocalPoint) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let j = 0; j < polygon.length; j++) {
    const c = polygon[j], d = polygon[(j + 1) % polygon.length];
    const x = cross(a, b, c), y = cross(a, b, d);
    const u = cross(c, d, a), v = cross(c, d, b);
    if (((x > 1e-9 && y < -1e-9) || (x < -1e-9 && y > 1e-9)) &&
      ((u > 1e-9 && v < -1e-9) || (u < -1e-9 && v > 1e-9))) return true;
  }
  return false;
}

/**
 * Material-specific fracture geometry on a surviving cell face:
 * - Brittle masonry/concrete/stone: sharp angular 5-6 vertex cleavage spalls
 *   (no repetitive circular/honeycomb dimples), with stepped mortar bias on brick.
 * - Steel: elongated ductile crease/dent along impact heading.
 * - Wood: sharp fibrous splinter notch stretched along grain.
 * - Glass: crisp angular triangular/pentagonal shard breakout.
 */
export function getChipProfile(cell: FractureCell): ChipProfile | null {
  if (!cell.scar || cell.stage === "removed" || cell.damage < 0.14) return null;
  const { scar } = cell;
  const thickness = cell.fullVolume / cell.area;
  const strength = clamp((cell.damage - 0.14) / 0.86, 0, 1);
  const material = scar.material;
  const brittle = isBrittleMaterial(material);

  // Use low-vertex sharp angular polygons for brittle materials instead of
  // 11-12 vertex circular rings that read as a smooth honeycomb of holes.
  const n = material === "glass" ? 5
    : material === "wood" ? 6
    : material === "steel" ? 8
    : material === "brick" ? 6
    : 5 + Math.floor(hash(`${scar.seed}:${cell.id}:sides`) * 2);

  const desired = brittle
    ? Math.sqrt(cell.area) * (0.20 + 0.62 * Math.pow(strength, 0.78))
    : Math.sqrt(cell.area) * (0.17 + 0.59 * Math.pow(strength, 0.72));

  const basePhase = scar.heading + (hash(`${scar.seed}:${cell.id}:phase`) - 0.5) * 1.1;
  const contour: LocalPoint[] = [];
  for (let i = 0; i < n; i++) {
    const jitterAngle = brittle ? 0.34 : 0.14;
    const theta = basePhase + (Math.PI * 2 * i) / n +
      jitterAngle * (hash(`${scar.seed}:${cell.id}:angle:${i}`) - 0.5);
    const dir: LocalPoint = [Math.cos(theta), Math.sin(theta)];
    const dist = rayDistance(scar.center, dir, cell.polygon);
    const aligned = Math.cos(theta - scar.heading);

    let stretch = 1;
    if (material === "wood") {
      stretch = 1 + aligned * aligned * 0.85;
    } else if (material === "steel") {
      stretch = 1 + aligned * aligned * 0.72;
    } else if (material === "brick") {
      // Stepped horizontal masonry courses & vertical head-joint cleavage
      const horizontalBias = Math.abs(dir[0]) > Math.abs(dir[1]) ? 1.24 : 0.78;
      stretch = horizontalBias;
    } else if (brittle) {
      // Irregular angular spall elongation along fracture direction
      stretch = 0.84 + Math.abs(aligned) * 0.52;
    } else if (material === "glass") {
      stretch = 0.78 + (i % 2 === 0 ? 0.45 : 0.05);
    }

    const jagged = brittle
      ? 0.54 + 0.72 * hash(`${scar.seed}:${cell.id}:edge:${i}`)
      : 0.72 + 0.44 * hash(`${scar.seed}:${cell.id}:edge:${i}`);
    const margin = brittle ? 0.92 : 0.88;
    const radius = Math.min(dist * margin, desired * stretch * jagged);
    contour.push([
      scar.center[0] + dir[0] * radius,
      scar.center[1] + dir[1] * radius,
    ]);
  }

  // Pull back only if an edge crosses a concave shared lattice seam.
  for (let pass = 0; pass < 18; pass++) {
    const valid = contour.every((p, i) => {
      const q = contour[(i + 1) % contour.length];
      return inside(p, cell.polygon) &&
        !crossesSeam(p, q, cell.polygon) &&
        [0.25, 0.5, 0.75].every(t =>
          inside([p[0] * (1 - t) + q[0] * t, p[1] * (1 - t) + q[1] * t], cell.polygon));
    });
    if (valid) break;
    for (const point of contour) {
      point[0] = scar.center[0] + (point[0] - scar.center[0]) * 0.83;
      point[1] = scar.center[1] + (point[1] - scar.center[1]) * 0.83;
    }
  }

  const through = cell.damage >= perforate[material];
  // Brittle peripheral spalls stay crisp and angular rather than deep round dents.
  const depthFactor = brittle
    ? clamp(0.10 + 0.58 * strength * toughness[material], 0, 0.68)
    : clamp(0.075 + 0.84 * strength * toughness[material], 0, 0.94);
  const depth = through ? thickness : thickness * depthFactor;
  return { contour, depth, through, area: area2(contour) };
}
