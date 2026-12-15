import type { BufferGeometry, Matrix4 } from "three";
import type { Vec3 } from "./types";

/**
 * Verify that a pointer-down raycast actually hit a triangle on the current
 * surviving surface. This is not an expanded hit box: holes have no triangles
 * and therefore cannot be selected.
 *
 * Points are world-space metres. Matrix4 elements are column-major (Three.js).
 * The tolerance covers floating-point raycast rounding, not pointer drift.
 */
export function isSurvivingSurfaceHit(
  geometry: BufferGeometry,
  matrixWorld: Matrix4,
  faceIndex: number | undefined,
  point: readonly number[],
  tolerance = 0.015,
): boolean {
  if (!Number.isSafeInteger(faceIndex) || faceIndex === undefined || faceIndex < 0 ||
      point.length !== 3 || !point.every(Number.isFinite) ||
      !Number.isFinite(tolerance) || tolerance <= 0) return false;
  const position = geometry.getAttribute("position");
  // The fracture renderer deliberately generates non-indexed triangles.
  if (!position || position.itemSize !== 3 ||
      faceIndex * 3 + 2 >= position.count || geometry.index !== null) return false;
  const e = matrixWorld.elements;
  if (e.length !== 16 || !Array.from(e).every(Number.isFinite)) return false;
  const worldVertex = (index: number): Vec3 => {
    const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
    return [
      e[0]*x + e[4]*y + e[8]*z + e[12],
      e[1]*x + e[5]*y + e[9]*z + e[13],
      e[2]*x + e[6]*y + e[10]*z + e[14],
    ];
  };
  const a = worldVertex(faceIndex * 3);
  const b = worldVertex(faceIndex * 3 + 1);
  const c = worldVertex(faceIndex * 3 + 2);
  const ab = b.map((v, i) => v-a[i]), ac = c.map((v, i) => v-a[i]);
  const ap = a.map((v, i) => point[i]-v);
  const dot = (u: number[], v: number[]) =>
    u[0]*v[0] + u[1]*v[1] + u[2]*v[2];
  const d00 = dot(ab, ab), d01 = dot(ab, ac), d11 = dot(ac, ac);
  const d20 = dot(ap, ab), d21 = dot(ap, ac);
  const denom = d00*d11 - d01*d01;
  if (!Number.isFinite(denom) || denom <= 1e-16) return false;
  const v = (d11*d20 - d01*d21) / denom;
  const w = (d00*d21 - d01*d20) / denom;
  const u = 1 - v - w;
  // Tolerance relative to face size keeps tiny genuine rims clickable, while
  // excluding a point in a neighboring aperture or detached surface.
  const margin = tolerance / Math.sqrt(Math.min(d00, d11));
  if (u < -margin || v < -margin || w < -margin) return false;
  const reconstructed = a.map((value, i) => value + ab[i]*v + ac[i]*w);
  return Math.hypot(...reconstructed.map((value, i) => value-point[i])) <= tolerance;
}

export interface FracturePointerPress {
  pointerId: number;
  clientX: number;
  clientY: number;
  revision: number;
  faceIndex: number;
  point: Vec3;
  pointerType?: string;
}

export function tapDragLimit(pointerType?: string): number {
  return pointerType === "touch" ? 26 : 14;
}

/** A press is valid for the same pointer and deliberate short click/tap.
 * The original down hit is the authoritative world target.
 */
export function resolveFracturePress(
  press: FracturePointerPress | null,
  up: { pointerId: number; clientX: number; clientY: number },
  currentRevision: number,
  survivingVolume: number,
  geometry: BufferGeometry,
  matrixWorld: Matrix4,
  options?: { allowRevisionAdvance?: boolean },
): Vec3 | null {
  if (
    !press ||
    press.pointerId !== up.pointerId ||
    (!options?.allowRevisionAdvance && press.revision !== currentRevision) ||
    survivingVolume <= 1e-8 ||
    Math.hypot(up.clientX - press.clientX, up.clientY - press.clientY) >
      tapDragLimit(press.pointerType) ||
    !isSurvivingSurfaceHit(geometry, matrixWorld, press.faceIndex, press.point)
  ) {
    return null;
  }
  return [...press.point] as Vec3;
}

export interface StrikeCandidatePart {
  id: string;
  kind: string;
}

/**
 * Budget impact slots primarily to structural/envelope elements (walls, windows,
 * columns, beams, slabs, doors, roofs) so decorative trims (`detail`) near the
 * clicked spot never starve the underlying wall or window of impact damage.
 */
export function selectStrikeCandidates<T extends StrikeCandidatePart>(
  parts: readonly T[],
  struckPartId: string,
  distanceOf: (part: T) => number,
  radius: number,
  structuralLimit: number,
  detailLimit = 4,
): T[] {
  const withinRadius = parts
    .filter((part) => part.id === struckPartId || distanceOf(part) <= radius)
    .sort((first, second) => {
      if (first.id === struckPartId) return -1;
      if (second.id === struckPartId) return 1;
      const firstDetail = first.kind === "detail" ? 1 : 0;
      const secondDetail = second.kind === "detail" ? 1 : 0;
      if (firstDetail !== secondDetail) return firstDetail - secondDetail;
      return distanceOf(first) - distanceOf(second);
    });

  const primary: T[] = [];
  const details: T[] = [];
  for (const part of withinRadius) {
    if (part.kind === "detail") {
      if (part.id === struckPartId || details.length < detailLimit) {
        details.push(part);
      }
    } else if (primary.length < structuralLimit) {
      primary.push(part);
    }
  }
  return [...primary, ...details];
}
