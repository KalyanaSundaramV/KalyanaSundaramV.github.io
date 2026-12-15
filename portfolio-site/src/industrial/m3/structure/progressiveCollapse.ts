import type { BuildingPartSpec, Vec3 } from "../../../lib/destruction";

export type CollapseDirection = readonly [number, number];

export type FailureOriginMode = "base" | "mid" | "roof" | "overturn";

export interface ProgressiveOrderOptions {
  /** World-space Y elevation where the initiating failure or strike occurred. */
  originY?: number;
  /** Optional explicit failure origin mode; inferred from originY when omitted. */
  mode?: FailureOriginMode;
  /** Optional structural storey/dependency level per part ID (lower = closer to ground bearing). */
  supportLevel?: ReadonlyMap<string, number>;
}

export function normalizeCollapseDirection(x: number, z: number): CollapseDirection | null {
  const length = Math.hypot(x, z);
  return Number.isFinite(length) && length > 1e-6 ? [x / length, z / length] : null;
}

/**
 * The solver decides WHAT fails. This helper decides only WHEN already failed
 * members are visually released. Prefer the solver's overturn direction;
 * otherwise use the failed-side centroid/strike relative to the assembly.
 */
export function resolveCollapseDirection(
  predicted: CollapseDirection | null | undefined,
  center: readonly [number, number, number],
  failedSide: readonly [number, number, number],
): CollapseDirection | null {
  return (predicted && normalizeCollapseDirection(predicted[0], predicted[1]))
    || normalizeCollapseDirection(failedSide[0] - center[0], failedSide[2] - center[2]);
}

function isLoadBearingKind(kind?: BuildingPartSpec["kind"]): boolean {
  return !kind || kind === "foundation" || kind === "column" || kind === "wall" ||
    kind === "beam" || kind === "slab" || kind === "roof";
}

function structuralPriority(kind?: BuildingPartSpec["kind"]): number {
  if (!kind) return 0;
  if (kind === "foundation" || kind === "column" || kind === "wall" ||
      kind === "beam" || kind === "slab" || kind === "roof") return 0;
  if (kind === "window" || kind === "door") return 1;
  return 2; // decorative trim/detail yields to load-bearing structural failures
}

/**
 * Infers failure origin mode from the initiating elevation relative to the
 * solver-confirmed failing members. Never infers failure itself.
 */
export function classifyFailureOrigin<
  T extends Pick<BuildingPartSpec, "position" | "scale">,
>(
  parts: readonly T[],
  originY?: number,
  hasOverturnDirection = false,
): FailureOriginMode {
  if (parts.length === 0) return "base";
  let minBottom = Infinity;
  let maxTop = -Infinity;
  for (const p of parts) {
    minBottom = Math.min(minBottom, p.position[1] - p.scale[1] * 0.5);
    maxTop = Math.max(maxTop, p.position[1] + p.scale[1] * 0.5);
  }
  if (originY === undefined || !Number.isFinite(originY)) {
    return hasOverturnDirection ? "overturn" : "base";
  }
  const span = Math.max(0.5, maxTop - minBottom);
  const relative = (originY - minBottom) / span;
  if (relative <= 0.36) return "base";
  if (relative >= 0.72) return "roof";
  return "mid";
}

/**
 * Failure-origin-aware ordering of solver-confirmed failures.
 * Never sorts unaffected parts into a release; operates on the forecast only.
 *
 * - Base-origin: releases failed lower bearings on the damaged side first so
 *   dependent upper sections descend/rotate under gravity causally instead of
 *   disintegrating the entire roof before ground supports let go.
 * - Mid-floor: releases locally failed members near the cut elevation first,
 *   then dependent sections above along the weak side.
 * - Roof-origin / high-overturn: leads with local upper failures on the weak side.
 * - Always prioritizes load-bearing members over decorative trim within a band.
 */
export function orderProgressiveFailures<
  T extends Pick<BuildingPartSpec, "id" | "position" | "scale"> &
    Partial<Pick<BuildingPartSpec, "kind" | "level">>,
>(
  parts: readonly T[],
  direction: CollapseDirection | null,
  options?: ProgressiveOrderOptions,
): T[] {
  if (parts.length === 0) return [];
  const projection = (p: T) => direction
    ? p.position[0] * direction[0] + p.position[2] * direction[1] : 0;
  let edge = -Infinity;
  let minBottom = Infinity;
  for (const p of parts) {
    edge = Math.max(edge, projection(p));
    minBottom = Math.min(minBottom, p.position[1] - p.scale[1] * 0.5);
  }
  const mode: FailureOriginMode = options?.mode ??
    classifyFailureOrigin(parts, options?.originY, direction !== null && options?.originY === undefined);
  const band = (p: T) => Math.floor(Math.max(0, edge - projection(p)) / 1.35 + 1e-8);
  const top = (p: T) => p.position[1] + p.scale[1] * 0.5;
  const bottom = (p: T) => p.position[1] - p.scale[1] * 0.5;
  const levelOf = (p: T) => options?.supportLevel?.get(p.id) ??
    (typeof p.level === "number" ? p.level : Math.floor(Math.max(0, bottom(p) - minBottom) / 2.6));
  const originY = options?.originY !== undefined && Number.isFinite(options.originY)
    ? options.originY : minBottom;

  return [...parts].sort((a, b) => {
    const bandDelta = band(a) - band(b);
    if (bandDelta !== 0) return bandDelta;

    if (mode === "base") {
      const aLevel = levelOf(a);
      const bLevel = levelOf(b);
      if (aLevel !== bLevel) return aLevel - bLevel;
      const rankDelta = structuralPriority(a.kind) - structuralPriority(b.kind);
      if (rankDelta !== 0) return rankDelta;
      const bottomDelta = bottom(a) - bottom(b);
      if (Math.abs(bottomDelta) > 0.15) return bottomDelta;
    } else if (mode === "mid") {
      const aDist = Math.floor(Math.abs(a.position[1] - originY) / 1.45);
      const bDist = Math.floor(Math.abs(b.position[1] - originY) / 1.45);
      if (aDist !== bDist) return aDist - bDist;
      const rankDelta = structuralPriority(a.kind) - structuralPriority(b.kind);
      if (rankDelta !== 0) return rankDelta;
      const aAbove = a.position[1] >= originY - 0.25 ? 0 : 1;
      const bAbove = b.position[1] >= originY - 0.25 ? 0 : 1;
      if (aAbove !== bAbove) return aAbove - bAbove;
      const bottomDelta = bottom(a) - bottom(b);
      if (Math.abs(bottomDelta) > 0.15) return bottomDelta;
    } else {
      // "roof" or "overturn": lead with local upper failures on the damaged/overturning side,
      // prioritizing load-bearing elements over decoration at the same elevation band.
      const aTier = Math.floor(top(a) / 1.6);
      const bTier = Math.floor(top(b) / 1.6);
      if (aTier !== bTier) return bTier - aTier;
      const rankDelta = structuralPriority(a.kind) - structuralPriority(b.kind);
      if (rankDelta !== 0) return rankDelta;
      const topDelta = top(b) - top(a);
      if (Math.abs(topDelta) > 0.15) return topDelta;
    }

    const projDelta = projection(b) - projection(a);
    if (Math.abs(projDelta) > 1e-6) return projDelta;
    if (isLoadBearingKind(a.kind) !== isLoadBearingKind(b.kind)) {
      return isLoadBearingKind(a.kind) ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function isCoherentFrameMember(part: BuildingPartSpec): boolean {
  return part.material === "steel" && (part.kind === "column" || part.kind === "beam");
}

/** Bounded, mass-independent launch speed for small visual fragments.
 * No upward kick is added to gravity-driven structural releases.
 * The vector is a velocity, not a force or a mass-dependent impulse.
 */
export function boundedFragmentVelocity(
  direction: Vec3, size: number, mode: "blast" | "impact" | "gravity",
): Vec3 {
  if (mode === "gravity") return [0, 0, 0];
  const length = Math.hypot(...direction);
  if (!Number.isFinite(length) || length <= 1e-6) return [0, 0, 0];
  const safeSize = Number.isFinite(size) ? Math.max(0.12, size) : 1;
  const speed = mode === "blast"
    ? Math.min(2.7, 1.35 / safeSize)
    : Math.min(1.55, 0.8 / safeSize);
  return [direction[0] * speed / length, direction[1] * speed / length, direction[2] * speed / length];
}
