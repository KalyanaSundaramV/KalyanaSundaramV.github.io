import { Euler, Quaternion, Vector3 } from "three";
import { cellRemovedVolume } from "./grid";
import { localToWorld, vecLocal, worldDirToLocal } from "./math";
import type { FractureCell, PartFractureState, Vec3 } from "./types";

export interface ClusterContinuityInfo {
  clusterId: string;
  cellIds: string[];
  volume: number;
  touchesBottom: boolean;
  touchesTop: boolean;
  minWorldY: number;
  maxWorldY: number;
  centroidWorld: Vec3;
  /** Center position in world space matching the original part's orientation. */
  boundsPosition: Vec3;
  /** Oriented local extents matching the original part's orientation. */
  boundsScale: Vec3;
}

export interface PartContinuityAnalysis {
  partId: string;
  survivingRatio: number;
  isVerticalMember: boolean;
  isSpanningMember: boolean;
  /** True when the part can no longer transmit loads across its vertical height or horizontal span. */
  severed: boolean;
  /** Highest world Y continuously connected to the member's base bearing edge, or -Infinity if the base/span path is lost. */
  groundedTopY: number;
  hasBottomToTopPath: boolean;
  hasSpanPath: boolean;
  minCrossSectionRatio: number;
  clusters: ClusterContinuityInfo[];
  groundedClusterIds: string[];
  detachedClusterIds: string[];
}

function neighborIndices(index: number, rows: number, columns: number): number[] {
  const r = Math.floor(index / columns);
  const c = index % columns;
  const result: number[] = [];
  if (r > 0) result.push(index - columns);
  if (r < rows - 1) result.push(index + columns);
  if (c > 0) result.push(index - 1);
  if (c < columns - 1) result.push(index + 1);
  return result;
}

function isLoadCarryingCell(cell: FractureCell): boolean {
  if (cell.stage === "removed" || cell.damage >= 0.95) return false;
  const remainingFraction = 1 - cellRemovedVolume(cell) / Math.max(1e-9, cell.fullVolume);
  return remainingFraction > 0.12;
}

function clusterBoundsInPartFrame(
  state: PartFractureState,
  cells: readonly FractureCell[],
  rotationQuat: Quaternion,
): { position: Vec3; scale: Vec3; minWorldY: number; maxWorldY: number } {
  const { axes, part } = state;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  let minWorldY = Infinity;
  let maxWorldY = -Infinity;

  const thickness = part.scale[axes.thickness];
  const halfT = thickness * 0.5;
  const pointVec = new Vector3();
  const posY = part.position[1];

  for (const cell of cells) {
    for (const [pu, pv] of cell.polygon) {
      if (pu < minU) minU = pu;
      if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv;
      if (pv > maxV) maxV = pv;
      for (const tz of [-halfT, halfT]) {
        const local = vecLocal(pu, pv, tz, axes);
        pointVec.set(local[0], local[1], local[2]).applyQuaternion(rotationQuat);
        const wy = posY + pointVec.y;
        if (wy < minWorldY) minWorldY = wy;
        if (wy > maxWorldY) maxWorldY = wy;
      }
    }
  }

  const centerU = (minU + maxU) * 0.5;
  const centerV = (minV + maxV) * 0.5;
  const spanU = Math.max(0.08, maxU - minU);
  const spanV = Math.max(0.08, maxV - minV);
  const position = localToWorld(part, vecLocal(centerU, centerV, 0, axes));
  const scale = vecLocal(spanU, spanV, thickness, axes);

  return { position, scale, minWorldY, maxWorldY };
}

/**
 * Inspects a partially fractured part for continuous vertical or spanning
 * load paths, handling arbitrary axis sorting (`axes.u`/`axes.v`) and
 * rotated parts without allocating per-frame state.
 */
export function analyzePartContinuity(state: PartFractureState): PartContinuityAnalysis {
  const { part, axes, rows, columns, cells } = state;
  const survivingRatio = state.survivingVolume / Math.max(1e-9, state.originalVolume);
  const rotationQuat = new Quaternion().setFromEuler(new Euler(...part.rotation));
  const upLocal = worldDirToLocal(part, [0, 1, 0]);
  const upU = upLocal[axes.u];
  const upV = upLocal[axes.v];
  const upT = upLocal[axes.thickness];

  const spanU = part.scale[axes.u];
  const spanV = part.scale[axes.v];
  const spanT = part.scale[axes.thickness];
  const worldHeight =
    Math.abs(upU) * spanU + Math.abs(upV) * spanV + Math.abs(upT) * spanT;

  // Approximate horizontal extent across X and Z in world space.
  const worldRight = worldDirToLocal(part, [1, 0, 0]);
  const worldFwd = worldDirToLocal(part, [0, 0, 1]);
  const worldWidth =
    Math.abs(worldRight[0]) * part.scale[0] +
    Math.abs(worldRight[1]) * part.scale[1] +
    Math.abs(worldRight[2]) * part.scale[2];
  const worldDepth =
    Math.abs(worldFwd[0]) * part.scale[0] +
    Math.abs(worldFwd[1]) * part.scale[1] +
    Math.abs(worldFwd[2]) * part.scale[2];
  const maxHorizontal = Math.max(worldWidth, worldDepth);

  const isVerticalMember =
    part.kind === "column" ||
    (part.kind === "wall" && worldHeight >= 0.85) ||
    (part.kind === "beam" && worldHeight >= 1.5 && maxHorizontal < worldHeight * 0.45);
  const isSpanningMember =
    !isVerticalMember &&
    (part.kind === "slab" || part.kind === "roof" || part.kind === "beam") &&
    maxHorizontal >= 2.0;

  const cellWorldY = new Float64Array(cells.length);
  let gridMinY = Infinity;
  let gridMaxY = -Infinity;
  let gridMinU = Infinity;
  let gridMaxU = -Infinity;

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const wy = part.position[1] + c.center[0] * upU + c.center[1] * upV;
    cellWorldY[i] = wy;
    if (wy < gridMinY) gridMinY = wy;
    if (wy > gridMaxY) gridMaxY = wy;
    if (c.center[0] < gridMinU) gridMinU = c.center[0];
    if (c.center[0] > gridMaxU) gridMaxU = c.center[0];
  }

  const dU = spanU / Math.max(1, columns);
  const dV = spanV / Math.max(1, rows);
  const stepY = Math.max(Math.abs(upU) * dU, Math.abs(upV) * dV, 0.12);
  const gridSpanY = Math.max(1e-6, gridMaxY - gridMinY);
  const endTolY = Math.min(gridSpanY * 0.32, Math.max(0.16, stepY * 0.72));

  const gridSpanU = Math.max(1e-6, gridMaxU - gridMinU);
  const endTolU = Math.min(gridSpanU * 0.32, Math.max(0.16, dU * 0.72));

  // Build 4-connected components over load-carrying cells.
  const indexById = new Map<string, number>();
  for (let i = 0; i < cells.length; i++) indexById.set(cells[i].id, i);

  const loadSeen = new Uint8Array(cells.length);
  let hasBottomToTopPath = false;
  let hasSpanPath = false;
  let maxBottomAnchoredLoadY = -Infinity;

  for (let i = 0; i < cells.length; i++) {
    if (loadSeen[i] || !isLoadCarryingCell(cells[i])) continue;
    const queue = [i];
    loadSeen[i] = 1;
    let touchesBottom = false;
    let touchesTop = false;
    let touchesLeftU = false;
    let touchesRightU = false;
    let compMaxY = -Infinity;

    for (let head = 0; head < queue.length; head++) {
      const k = queue[head];
      const cell = cells[k];
      const wy = cellWorldY[k];
      if (wy <= gridMinY + endTolY) touchesBottom = true;
      if (wy >= gridMaxY - endTolY) touchesTop = true;
      if (wy > compMaxY) compMaxY = wy;
      if (cell.center[0] <= gridMinU + endTolU) touchesLeftU = true;
      if (cell.center[0] >= gridMaxU - endTolU) touchesRightU = true;

      for (const next of neighborIndices(k, rows, columns)) {
        if (loadSeen[next] || !isLoadCarryingCell(cells[next])) continue;
        loadSeen[next] = 1;
        queue.push(next);
      }
    }

    if (touchesBottom && touchesTop) hasBottomToTopPath = true;
    if (touchesLeftU && touchesRightU) hasSpanPath = true;
    if (touchesBottom && compMaxY > maxBottomAnchoredLoadY) {
      maxBottomAnchoredLoadY = compMaxY;
    }
  }

  // Measure horizontal cross-section preservation across vertical slices (for vertical members)
  // or longitudinal slices (for horizontal spans).
  let minCrossSectionRatio = 1;
  let lowestConstrictedY = Infinity;

  if (isVerticalMember && gridSpanY > stepY * 1.5) {
    const bucketCount = Math.max(3, Math.min(28, Math.round(gridSpanY / Math.max(0.22, stepY))));
    const totalArea = new Float64Array(bucketCount);
    const liveArea = new Float64Array(bucketCount);
    const bucketMaxY = new Float64Array(bucketCount);

    for (let b = 0; b < bucketCount; b++) {
      bucketMaxY[b] = gridMinY + ((b + 1) / bucketCount) * gridSpanY;
    }

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const norm = (cellWorldY[i] - gridMinY) / gridSpanY;
      const b = Math.min(bucketCount - 1, Math.max(0, Math.floor(norm * bucketCount)));
      totalArea[b] += c.area;
      if (isLoadCarryingCell(c)) {
        const remFrac = Math.max(0, 1 - cellRemovedVolume(c) / Math.max(1e-9, c.fullVolume));
        liveArea[b] += c.area * remFrac;
      }
    }

    for (let b = 0; b < bucketCount; b++) {
      if (totalArea[b] <= 1e-9) continue;
      const ratio = liveArea[b] / totalArea[b];
      if (ratio < minCrossSectionRatio) minCrossSectionRatio = ratio;
      if (ratio < 0.14 && lowestConstrictedY === Infinity) {
        lowestConstrictedY = b === 0 ? -Infinity : gridMinY + (b / bucketCount) * gridSpanY;
      }
    }
  } else if (isSpanningMember && gridSpanU > dU * 1.5) {
    const bucketCount = Math.max(3, Math.min(24, Math.round(gridSpanU / Math.max(0.25, dU))));
    const totalArea = new Float64Array(bucketCount);
    const liveArea = new Float64Array(bucketCount);
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const norm = (c.center[0] - gridMinU) / gridSpanU;
      const b = Math.min(bucketCount - 1, Math.max(0, Math.floor(norm * bucketCount)));
      totalArea[b] += c.area;
      if (isLoadCarryingCell(c)) {
        const remFrac = Math.max(0, 1 - cellRemovedVolume(c) / Math.max(1e-9, c.fullVolume));
        liveArea[b] += c.area * remFrac;
      }
    }
    for (let b = 0; b < bucketCount; b++) {
      if (totalArea[b] <= 1e-9) continue;
      const ratio = liveArea[b] / totalArea[b];
      if (ratio < minCrossSectionRatio) minCrossSectionRatio = ratio;
    }
  }

  // Classify visual clusters (from state.clusters) into grounded bottom vs detached upper clusters.
  const clusterInfos: ClusterContinuityInfo[] = [];
  const groundedClusterIds: string[] = [];
  const detachedClusterIds: string[] = [];
  let maxVisualGroundedTopY = -Infinity;

  for (const cluster of state.clusters) {
    const clusterCells: FractureCell[] = [];
    let touchesBottom = false;
    let touchesTop = false;
    for (const cid of cluster.cellIds) {
      const idx = indexById.get(cid);
      if (idx === undefined) continue;
      const cell = cells[idx];
      clusterCells.push(cell);
      const wy = cellWorldY[idx];
      if (wy <= gridMinY + endTolY) touchesBottom = true;
      if (wy >= gridMaxY - endTolY) touchesTop = true;
    }
    if (!clusterCells.length) continue;

    const bounds = clusterBoundsInPartFrame(state, clusterCells, rotationQuat);
    const info: ClusterContinuityInfo = {
      clusterId: cluster.id,
      cellIds: cluster.cellIds,
      volume: cluster.volume,
      touchesBottom,
      touchesTop,
      minWorldY: bounds.minWorldY,
      maxWorldY: bounds.maxWorldY,
      centroidWorld: cluster.centroidWorld,
      boundsPosition: bounds.position,
      boundsScale: bounds.scale,
    };
    clusterInfos.push(info);

    if (isVerticalMember) {
      if (touchesBottom && clusterCells.some(isLoadCarryingCell)) {
        groundedClusterIds.push(cluster.id);
        if (bounds.maxWorldY > maxVisualGroundedTopY) {
          maxVisualGroundedTopY = bounds.maxWorldY;
        }
      } else {
        detachedClusterIds.push(cluster.id);
      }
    } else if (state.clusters.length > 1) {
      // Keep the largest remaining visual cluster as primary unless the whole part fails.
      groundedClusterIds.push(cluster.id);
    } else {
      groundedClusterIds.push(cluster.id);
    }
  }

  let severed = false;
  let groundedTopY = part.position[1] + worldHeight * 0.5;

  if (survivingRatio <= 0.08) {
    severed = true;
    groundedTopY = -Infinity;
  } else if (isVerticalMember) {
    const neckedOut = worldHeight >= 1.8 && minCrossSectionRatio < 0.14;
    severed = !hasBottomToTopPath || neckedOut || survivingRatio <= 0.18;
    if (severed) {
      if (groundedClusterIds.length === 0 || maxBottomAnchoredLoadY === -Infinity) {
        groundedTopY = -Infinity;
      } else if (lowestConstrictedY < maxVisualGroundedTopY) {
        groundedTopY = Math.max(-Infinity, lowestConstrictedY);
      } else {
        groundedTopY = maxVisualGroundedTopY;
      }
    }
  } else if (isSpanningMember) {
    severed = !hasSpanPath || minCrossSectionRatio < 0.14 || survivingRatio <= 0.24;
    if (severed) groundedTopY = -Infinity;
  }

  return {
    partId: part.id,
    survivingRatio,
    isVerticalMember,
    isSpanningMember,
    severed,
    groundedTopY,
    hasBottomToTopPath,
    hasSpanPath,
    minCrossSectionRatio,
    clusters: clusterInfos,
    groundedClusterIds,
    detachedClusterIds,
  };
}
