import { area2, centroid2, clamp, hash } from "./math";
import { getChipProfile } from "./chips";
import type { FractureCell, FractureConfig, FractureMaterial, FracturePart, PartFractureState } from "./types";

const REMOVAL_THRESHOLD: Record<FractureMaterial, number> = {
  brick: 0.78,
  concrete: 0.84,
  "reinforced-concrete": 0.88,
  stone: 0.84,
  plaster: 0.74,
  tile: 0.76,
  glass: 0.66,
  wood: 0.94,
  steel: 1.0,
};

/** Shared, deterministic jittered lattice: adjacent cells meet exactly, including edge midpoints. */
export function createPartGrid(part: FracturePart, config: FractureConfig): PartFractureState {
  if (part.scale.some((n) => !Number.isFinite(n) || n <= 0)) {
    throw new Error(`Invalid dimensions for fracture part ${part.id}`);
  }
  const axesSorted = ([0, 1, 2] as const).slice().sort(
    (a, b) => part.scale[b] - part.scale[a] || a - b,
  );
  const [u, v, thickness] = axesSorted;
  const axes = { u, v, thickness };
  const [width, height, depth] = [part.scale[u], part.scale[v], part.scale[thickness]];
  const size = Math.max(0.12, config.cellSize);
  let columns = Math.max(1, Math.ceil(width / size));
  let rows = Math.max(1, Math.ceil(height / size));
  const max = Math.max(1, Math.floor(config.maxCellsPerPart));
  const factor = Math.sqrt(Math.min(1, max / (rows * columns)));
  columns = Math.max(1, Math.floor(columns * factor));
  rows = Math.max(1, Math.floor(rows * factor));
  while (columns * rows > max) {
    if (columns >= rows) columns--;
    else rows--;
  }
  const dx = width / columns, dy = height / rows;
  const corner = (col: number, row: number): [number, number] => {
    const border = col === 0 || col === columns || row === 0 || row === rows;
    const ux = -width / 2 + dx * col;
    const vy = -height / 2 + dy * row;
    if (border) return [ux, vy];
    // Stronger interior irregularity produces realistic jagged broken masonry
    // boundaries while keeping every cell star-shaped and non-self-intersecting.
    const jitter = Math.min(dx, dy) * 0.21;
    return [
      ux + (hash(`${config.seed}:${part.id}:x:${col}:${row}`) * 2 - 1) * jitter,
      vy + (hash(`${config.seed}:${part.id}:y:${col}:${row}`) * 2 - 1) * jitter,
    ];
  };
  const middle = (a: [number, number], b: [number, number],
    key: string): [number, number] => {
    const ux = (a[0] + b[0]) / 2, vy = (a[1] + b[1]) / 2;
    // Keep the original rectangular exterior boundary exact. Only *interior*
    // lattice edges are jagged; otherwise neighboring building parts develop gaps.
    if (Math.abs(a[1] - b[1]) < 1e-9 &&
      Math.abs(Math.abs(a[1]) - height / 2) < 1e-9) return [ux, a[1]];
    if (Math.abs(a[0] - b[0]) < 1e-9 &&
      Math.abs(Math.abs(a[0]) - width / 2) < 1e-9) return [a[0], vy];
    // Shared by two cells because key identifies a lattice edge, not a cell.
    const offset = (hash(`${config.seed}:${part.id}:${key}`) - 0.5)
      * Math.min(dx, dy) * 0.36;
    const norm = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [clamp(ux - (b[1] - a[1]) / norm * offset, -width / 2, width / 2),
      clamp(vy + (b[0] - a[0]) / norm * offset, -height / 2, height / 2)];
  };
  const cells: FractureCell[] = [];
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const bl = corner(column, row);
    const br = corner(column + 1, row);
    const tr = corner(column + 1, row + 1);
    const tl = corner(column, row + 1);
    const polygon: [number, number][] = [
      bl, middle(bl, br, `h:${column}:${row}`),
      br, middle(br, tr, `v:${column + 1}:${row}`),
      tr, middle(tl, tr, `h:${column}:${row + 1}`),
      tl, middle(bl, tl, `v:${column}:${row}`),
    ];
    const area = area2(polygon);
    cells.push({
      id: `${part.id}:${row}:${column}`,
      row, column, polygon, center: centroid2(polygon),
      area, fullVolume: area * depth, damage: 0, stage: "intact", dentSide: 1,
    });
  }
  const originalVolume = cells.reduce((sum, c) => sum + c.fullVolume, 0);
  return {
    part, axes, rows, columns, cells, revision: 0,
    originalVolume, removedVolume: 0, survivingVolume: originalVolume, clusters: [],
  };
}
type VolumeCacheEntry = {
  damage: number; stage: FractureCell["stage"]; id: string; area: number;
  fullVolume: number; centerX: number; centerY: number; heading: number;
  material: NonNullable<FractureCell["scar"]>["material"]; seed: number;
  polygon: number[]; volume: number;
};
// The solver evaluates the same chipped cell repeatedly per damage event
// (ledger, centroid, connectivity and continuity). Keep the exact scalar
// result, not a second geometric approximation or mutable ChipProfile.
const removedVolumeCache = new WeakMap<FractureCell, VolumeCacheEntry>();
/** Same polygon and depth as the rendered cut; no fictitious pyramid mass. */
export function cellRemovedVolume(cell: FractureCell): number {
  if (cell.stage === "removed") return cell.fullVolume;
  const scar = cell.scar;
  if (!scar || cell.damage < 0.14) return 0;
  const cached = removedVolumeCache.get(cell);
  if (cached && cached.damage === cell.damage && cached.stage === cell.stage &&
      cached.id === cell.id && cached.area === cell.area && cached.fullVolume === cell.fullVolume &&
      cached.centerX === scar.center[0] && cached.centerY === scar.center[1] &&
      cached.heading === scar.heading && cached.material === scar.material && cached.seed === scar.seed &&
      cached.polygon.length === cell.polygon.length * 2) {
    let same = true;
    for (let i = 0; i < cell.polygon.length; i++) {
      if (cached.polygon[i * 2] !== cell.polygon[i][0] ||
          cached.polygon[i * 2 + 1] !== cell.polygon[i][1]) { same = false; break; }
    }
    if (same) return cached.volume;
  }
  const profile = getChipProfile(cell);
  const volume = profile ? Math.min(cell.fullVolume, profile.area * profile.depth) : 0;
  removedVolumeCache.set(cell, {
    damage: cell.damage, stage: cell.stage, id: cell.id, area: cell.area, fullVolume: cell.fullVolume,
    centerX: scar.center[0], centerY: scar.center[1], heading: scar.heading,
    material: scar.material, seed: scar.seed,
    polygon: cell.polygon.flat(), volume,
  });
  return volume;
}
export function stageOf(damage: number, material?: FractureMaterial): FractureCell["stage"] {
  const removeAt = material ? REMOVAL_THRESHOLD[material] : 1;
  return damage >= removeAt ? "removed" : damage >= 0.42 ? "cratered"
    : damage >= 0.14 ? "cracked" : "intact";
}
