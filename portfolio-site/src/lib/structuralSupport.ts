import type { BuildingPartSpec, Vec3 } from "@/lib/destruction";

export type PartBounds = {
  min: Vec3;
  max: Vec3;
};

type HorizontalAxis = 0 | 2;

// Glass and doors sit in openings and carry nothing. Trim needs support
// itself and only carries parts lighter than it is (a fire-escape landing
// holds its railing), so a facade batten cannot hold up the walls it touches.
const NEVER_BEARING = new Set<BuildingPartSpec["kind"]>(["window", "door"]);

export function isDecorativeBeam(part: BuildingPartSpec): boolean {
  if (part.kind !== "beam") return false;
  const [sx, sy, sz] = part.scale;
  // Thin facade lattice slats (e.g. Machiya mullions) or short handrail stanchions
  return (
    (sy < 0.24 && Math.min(sx, sz) < 0.28 && Math.max(sx, sz) > 1.8) ||
    (sx < 0.30 && sz < 0.30 && sy < 1.3)
  );
}

const GROUND_CLEARANCE = 0.12;
const CONTACT_TOLERANCE = 0.22;
const VERTICAL_CONTACT_TOLERANCE = 0.3;
// How far a part's centre of mass may sit beyond its supported contact span.
const CANTILEVER = 0.25;

// World-space AABB of the rotated part (three.js Euler order XYZ).
export function getPartBounds(part: BuildingPartSpec): PartBounds {
  const [rx, ry, rz] = part.rotation;
  const [cx, sx] = [Math.cos(rx), Math.sin(rx)];
  const [cy, sy] = [Math.cos(ry), Math.sin(ry)];
  const [cz, sz] = [Math.cos(rz), Math.sin(rz)];
  const rotation = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * cz * sy, cx * cz - sx * sz * sy, -sx * cy],
    [sx * sz - cx * cz * sy, sx * cz + cx * sz * sy, cx * cy],
  ];
  const half = part.scale.map((size) => size / 2);
  const extent = rotation.map((row) =>
    row.reduce((sum, value, index) => sum + Math.abs(value) * half[index], 0),
  );
  return {
    min: [
      part.position[0] - extent[0],
      part.position[1] - extent[1],
      part.position[2] - extent[2],
    ],
    max: [
      part.position[0] + extent[0],
      part.position[1] + extent[1],
      part.position[2] + extent[2],
    ],
  };
}

function overlapsAxis(
  firstMin: number,
  firstMax: number,
  secondMin: number,
  secondMax: number,
  tolerance = CONTACT_TOLERANCE,
) {
  return firstMax + tolerance >= secondMin && secondMax + tolerance >= firstMin;
}

export function partsTouch(first: BuildingPartSpec, second: BuildingPartSpec) {
  const a = getPartBounds(first);
  const b = getPartBounds(second);
  return (
    overlapsAxis(a.min[0], a.max[0], b.min[0], b.max[0]) &&
    overlapsAxis(
      a.min[1],
      a.max[1],
      b.min[1],
      b.max[1],
      VERTICAL_CONTACT_TOLERANCE,
    ) &&
    overlapsAxis(a.min[2], a.max[2], b.min[2], b.max[2])
  );
}

export function hasVerticalLoadPath(
  part: BuildingPartSpec,
  support: BuildingPartSpec,
) {
  const loadBounds = getPartBounds(part);
  const supportBounds = getPartBounds(support);
  const verticalGap = loadBounds.min[1] - supportBounds.max[1];
  return (
    support.position[1] <= part.position[1] + 0.08 &&
    verticalGap >= -0.32 &&
    verticalGap <= 0.38 &&
    overlapsAxis(
      loadBounds.min[0],
      loadBounds.max[0],
      supportBounds.min[0],
      supportBounds.max[0],
      0.18,
    ) &&
    overlapsAxis(
      loadBounds.min[2],
      loadBounds.max[2],
      supportBounds.min[2],
      supportBounds.max[2],
      0.18,
    )
  );
}

const volume = (part: BuildingPartSpec) =>
  part.scale[0] * part.scale[1] * part.scale[2];

// Whether the supporter spans past one end of the wall along its length:
// a neighbouring wall or a cross wall at the corner, not a column standing
// against the middle of its face.
function reachesWallEnd(wall: BuildingPartSpec, support: BuildingPartSpec) {
  const a = getPartBounds(wall);
  const b = getPartBounds(support);
  const axis: HorizontalAxis =
    a.max[0] - a.min[0] >= a.max[2] - a.min[2] ? 0 : 2;
  return b.min[axis] < a.min[axis] + 0.05 || b.max[axis] > a.max[axis] - 0.05;
}

// A supporter must be able to carry the part, touch it, and reach below the
// part's centre: nothing hangs from the parts above it. Walls are masonry:
// they are carried from below or tied in at their ends, never by a column
// against their face, and a raised floor's edge cannot carry one.
function canBear(
  support: BuildingPartSpec,
  part: BuildingPartSpec,
  groundSlabs: ReadonlySet<string>,
  framedWindows: ReadonlySet<string>,
  severedCutTopY?: ReadonlyMap<string, number>,
) {
  if (support.id === part.id || NEVER_BEARING.has(support.kind)) return false;
  if (isDecorativeBeam(support) && part.kind !== "detail") return false;
  if (severedCutTopY?.has(support.id)) {
    const cutTopY = severedCutTopY.get(support.id)!;
    if (!Number.isFinite(cutTopY)) return false;
    const partBounds = getPartBounds(part);
    if (
      partBounds.min[1] > cutTopY + 0.14 ||
      (part.kind !== "detail" && part.position[1] > cutTopY + 0.35)
    ) {
      return false;
    }
  }
  // Glass set into masonry goes with its wall (or stands on a ground-level
  // sill, as a shopfront does); curtain glazing hung from floors and beams
  // keeps those supports.
  if (
    framedWindows.has(part.id) &&
    support.kind !== "wall" &&
    support.kind !== "foundation" &&
    !groundSlabs.has(support.id)
  ) {
    return false;
  }
  if (support.kind === "detail" && volume(support) <= volume(part)) {
    return false;
  }
  if (getPartBounds(support).min[1] > part.position[1]) return false;
  const below = hasVerticalLoadPath(part, support);
  if (part.kind === "wall") {
    // Masonry panels need masonry or a grounded slab beneath them; facade
    // columns and trim touching their face do not replace a missing storey.
    if (part.id.startsWith('industrial-') && part.material !== "steel" && support.kind !== "wall" &&
        support.kind !== "foundation" && !groundSlabs.has(support.id)) return false;
    if (support.kind === "slab" && !groundSlabs.has(support.id)) return false;
    if (!below && !reachesWallEnd(part, support)) return false;
  }
  if (part.kind === "slab") {
    // Upper slabs must bear vertically on supports beneath them, not hang laterally from a wall face.
    if (!below && support.kind !== "foundation" && !groundSlabs.has(support.id)) {
      return false;
    }
  }
  return below || partsTouch(part, support);
}

// Checked along both horizontal axes for heavy structural members so a slab,
// roof, or upper wall cannot cantilever endlessly off one surviving rear edge.
function centredOverSupport(
  part: BuildingPartSpec,
  supporters: BuildingPartSpec[],
  groundSlabs: ReadonlySet<string>,
) {
  const bounds = getPartBounds(part);
  const spanX = bounds.max[0] - bounds.min[0];
  const spanZ = bounds.max[2] - bounds.min[2];
  const longAxis: HorizontalAxis = spanX >= spanZ ? 0 : 2;
  const crossAxis: HorizontalAxis = longAxis === 0 ? 2 : 0;

  const axisRange = (axis: HorizontalAxis) => {
    const partMin = bounds.min[axis];
    const partMax = bounds.max[axis];
    let low = Infinity;
    let high = -Infinity;
    for (const support of supporters) {
      const supportBounds = getPartBounds(support);
      low = Math.min(
        low,
        Math.max(partMin, supportBounds.min[axis] - CONTACT_TOLERANCE),
      );
      high = Math.max(
        high,
        Math.min(partMax, supportBounds.max[axis] + CONTACT_TOLERANCE),
      );
    }
    return { partMin, partMax, low, high, span: partMax - partMin };
  };

  const primary = axisRange(longAxis);
  const primaryCentre = (primary.partMin + primary.partMax) / 2;
  if (
    primaryCentre < primary.low - CANTILEVER ||
    primaryCentre > primary.high + CANTILEVER
  ) {
    return false;
  }

  // Fixtures, windows, doors, and narrow cantilevered details keep primary-axis behavior.
  if (
    part.kind === "window" ||
    part.kind === "door" ||
    part.kind === "detail" ||
    isDecorativeBeam(part)
  ) {
    return true;
  }

  const cross = axisRange(crossAxis);
  const crossCentre = (cross.partMin + cross.partMax) / 2;
  const crossMargin = Math.max(CANTILEVER, cross.span * 0.22);
  if (
    crossCentre < cross.low - crossMargin ||
    crossCentre > cross.high + crossMargin
  ) {
    return false;
  }

  // Wide floor plates and roofs need distributed support across their footprint
  // rather than hovering off one thin remaining corner pier or rear wall plane.
  if (
    (part.kind === "slab" || part.kind === "roof") &&
    Math.max(spanX, spanZ) >= 3.0 &&
    !supporters.some(
      (s) => s.kind === "foundation" || groundSlabs.has(s.id),
    )
  ) {
    const primaryCoverage = Math.max(0, primary.high - primary.low);
    const crossCoverage = Math.max(0, cross.high - cross.low);
    if (
      primaryCoverage < primary.span * 0.45 ||
      (cross.span >= 2.5 && crossCoverage < cross.span * 0.42)
    ) {
      return false;
    }
  }

  // Long horizontal spanning beams/lintels (e.g. front eave beams, pediment lintels)
  // require outer span coverage across both sides AND cannot bridge an unsupported
  // interior gap wider than 58% of their span when middle supports are destroyed.
  if (
    part.kind === "beam" &&
    primary.span >= 5.0 &&
    !supporters.some((s) => s.kind === "foundation" || groundSlabs.has(s.id))
  ) {
    const primaryCoverage = Math.max(0, primary.high - primary.low);
    if (primaryCoverage < primary.span * 0.52) {
      return false;
    }
    if (primary.span >= 10.6) {
      const intervals = supporters
        .map((s) => {
          const sb = getPartBounds(s);
          return [
            Math.max(primary.partMin, sb.min[longAxis] - CONTACT_TOLERANCE),
            Math.min(primary.partMax, sb.max[longAxis] + CONTACT_TOLERANCE),
          ] as const;
        })
        .filter(([a, b]) => b > a)
        .sort((a, b) => a[0] - b[0]);
      let maxGap = 0;
      let cursor = intervals[0]?.[1] ?? primary.partMin;
      for (let i = 1; i < intervals.length; i++) {
        const [start, end] = intervals[i];
        if (start > cursor) {
          maxGap = Math.max(maxGap, start - cursor);
        }
        cursor = Math.max(cursor, end);
      }
      if (maxGap > primary.span * 0.52) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Returns the intact parts with no load path to the ground. Support grows
 * outward from grounded parts: a part joins once load-bearing supported
 * neighbours hold it around its centre of mass (within a short cantilever),
 * and severed vertical/spanning members stop transmitting load past the cut.
 */
export function analyzeStructuralSupport(
  parts: BuildingPartSpec[],
  failedPartIds: ReadonlySet<string>,
  severedCutTopY?: ReadonlyMap<string, number>,
) {
  const intact = parts.filter((part) => !failedPartIds.has(part.id));
  const supported = new Set(
    intact
      .filter(
        (part) =>
          (part.kind === "foundation" ||
            getPartBounds(part).min[1] <= GROUND_CLEARANCE) &&
          severedCutTopY?.get(part.id) !== -Infinity,
      )
      .map((part) => part.id),
  );

  // Windows set into a wall opening (touching a wall in the original
  // building), as opposed to curtain glazing.
  const framedWindows = new Set(
    parts
      .filter(
        (part) =>
          part.kind === "window" &&
          parts.some((wall) => wall.kind === "wall" && partsTouch(part, wall)),
      )
      .map((part) => part.id),
  );

  // Slabs bearing directly on a foundation act as ground for walls.
  const foundations = intact.filter((part) => part.kind === "foundation");
  const groundSlabs = new Set(
    intact
      .filter(
        (part) =>
          part.kind === "slab" &&
          severedCutTopY?.get(part.id) !== -Infinity &&
          foundations.some(
            (foundation) =>
              hasVerticalLoadPath(part, foundation) ||
              partsTouch(part, foundation),
          ),
      )
      .map((part) => part.id),
  );

  let changed = true;
  while (changed) {
    changed = false;
    for (const part of intact) {
      if (supported.has(part.id)) continue;
      const supporters = intact.filter(
        (support) =>
          supported.has(support.id) &&
          canBear(support, part, groundSlabs, framedWindows, severedCutTopY),
      );
      if (
        supporters.length > 0 &&
        centredOverSupport(part, supporters, groundSlabs)
      ) {
        supported.add(part.id);
        changed = true;
      }
    }
  }

  return intact.filter((part) => !supported.has(part.id));
}

/**
 * Orders a collapse outward from what failed: wave 0 holds the unsupported
 * parts touching a failed part, each later wave the parts touching the wave
 * before. Released one wave at a time, a chain reaction reads as a cascade
 * and each section's fall gets its own time (the domino contract needs it).
 * Parts touching nothing that failed join wave 0.
 */
export function collapseWaves(
  parts: readonly BuildingPartSpec[],
  failedPartIds: ReadonlySet<string>,
  unsupported: readonly BuildingPartSpec[],
): BuildingPartSpec[][] {
  const failed = parts.filter((part) => failedPartIds.has(part.id));
  const linked = (a: BuildingPartSpec, b: BuildingPartSpec) =>
    partsTouch(a, b) || hasVerticalLoadPath(a, b) || hasVerticalLoadPath(b, a);

  let remaining = [...unsupported];
  let frontier = failed;
  const waves: BuildingPartSpec[][] = [];
  while (remaining.length > 0) {
    const wave = remaining.filter((part) =>
      frontier.some((edge) => linked(part, edge)),
    );
    if (wave.length === 0) {
      if (waves.length === 0) waves.push([]);
      waves[0].push(...remaining);
      break;
    }
    waves.push(wave);
    remaining = remaining.filter((part) => !wave.includes(part));
    frontier = wave;
  }
  return waves;
}

/**
 * M2.7 / M3 early pass — critical ground-support failure independent of
 * accidental contact with facade trim or a surviving high-level slab.
 * This supplements (does not replace) the geometric load-path traversal.
 * Only industrial columns / piers / foundations can trigger it.
 */
export function analyzeCriticalBaseFailure(
  parts: BuildingPartSpec[],
  failedIds: ReadonlySet<string>,
): BuildingPartSpec[] {
  const intact = parts.filter(p => !failedIds.has(p.id));
  const foundationBroken = parts.some(p =>
    p.kind === "foundation" && failedIds.has(p.id)
  );
  if (foundationBroken) {
    return intact.filter(p => p.kind !== "foundation" &&
      p.position[1] > 0.95);
  }

  // Columns touching the ground are deliberate load-bearing members.
  // Decorative battens / window frames never count toward the threshold.
  const piers = parts.filter(p => p.kind === "column" &&
    getPartBounds(p).min[1] < 1.2 &&
    getPartBounds(p).max[1] > 2.0
  );
  if (piers.length < 3) return [];

  const xs = piers.map(p => p.position[0]);
  const center = (Math.min(...xs) + Math.max(...xs)) / 2;
  const halfSpan = Math.max(1, (Math.max(...xs) - Math.min(...xs)) / 2);
  const zone = (x: number): number =>
    x < center - halfSpan * 0.36 ? -1 :
    x > center + halfSpan * 0.36 ? 1 : 0;

  const groundWalls = parts.filter(p =>
    p.kind === "wall" && getPartBounds(p).min[1] < 1.5 &&
    getPartBounds(p).max[1] > 1.0
  );
  const lostZones: number[] = [];
  for (const side of [-1, 0, 1]) {
    const supports = piers.filter(p => zone(p.position[0]) === side);
    const broken = supports.filter(p => failedIds.has(p.id));
    const walls = groundWalls.filter(p => zone(p.position[0]) === side);
    const failedWalls = walls.filter(p => failedIds.has(p.id));

    // Structural pier failures or a breached load-bearing ground-storey
    // masonry bay may trigger localized upper-floor failure. A single
    // cosmetic window, sign, or isolated brick still cannot collapse it.
    const lostPiers = broken.length >= 2 &&
      broken.length / Math.max(1, supports.length) >= 0.25;
    const lostMasonry = failedWalls.length >= 2 &&
      failedWalls.length / Math.max(1, walls.length) >= 0.45;
    if (lostPiers || lostMasonry) {
      lostZones.push(side);
    }
  }
  if (!lostZones.length) return [];

  const failedCount = piers.filter(p => failedIds.has(p.id)).length;
  const failedWallCount = groundWalls.filter(p => failedIds.has(p.id)).length;
  const majorFailure = lostZones.length >= 2 ||
    failedCount / piers.length >= 0.55 ||
    failedWallCount / Math.max(1, groundWalls.length) >= 0.6;

  // Releases upper portions in the failed bay first; widespread base
  // failures also release cross-spanning slabs and the main roof.
  return intact.filter(part => {
    if (part.kind === "foundation") return false;
    const bounds = getPartBounds(part);
    if (bounds.max[1] < 1.95) return false;
    if (majorFailure) return true;
    const nearBay = lostZones.includes(zone(part.position[0]));
    const crossesBay = part.kind === "slab" || part.kind === "roof";
    return nearBay && !crossesBay;
  });
}

/**
 * M2.9: direct-support dependency check.
 *
 * The broad contact graph is intentionally forgiving of cross-wall bracing,
 * but after a collapse that can leave a panel held by the end of an adjacent
 * façade even though every bearing piece immediately beneath it has fallen.
 * This second pass tracks original bearing elements and recursively detaches
 * sections after a substantial proportion of that bearing has been lost.
 *
 * The graph is evaluated only after genuine structural damage. Decorative
 * parts never initiate loss of bearing on their own.
 */
export function analyzeDependentFailures(
  parts: BuildingPartSpec[],
  failedPartIds: ReadonlySet<string>,
  alreadyUnsupported: readonly BuildingPartSpec[] = [],
  severedCutTopY?: ReadonlyMap<string, number>,
): BuildingPartSpec[] {
  const byId = new Map(parts.map((part) => [part.id, part]));
  const bounds = new Map(parts.map((part) => [part.id, getPartBounds(part)]));
  const isStructure = (part: BuildingPartSpec) =>
    (part.kind === "foundation" ||
      part.kind === "column" ||
      part.kind === "beam" ||
      part.kind === "slab" ||
      part.kind === "roof" ||
      part.kind === "wall") &&
    !isDecorativeBeam(part);
  const hasSeveredStructure = severedCutTopY
    ? [...severedCutTopY.keys()].some((id) => {
        const part = byId.get(id);
        return part && isStructure(part);
      })
    : false;
  const initialStructuralLoss =
    hasSeveredStructure ||
    [...failedPartIds].some((id) => {
      const part = byId.get(id);
      return part && isStructure(part);
    }) ||
    alreadyUnsupported.some(isStructure);
  if (!initialStructuralLoss) return [];

  const released = new Set<string>([
    ...failedPartIds,
    ...alreadyUnsupported.map((part) => part.id),
  ]);

  const isParentLostForPart = (parentId: string, child: BuildingPartSpec) => {
    if (released.has(parentId)) return true;
    const cutY = severedCutTopY?.get(parentId);
    if (cutY === undefined) return false;
    if (!Number.isFinite(cutY)) return true;
    const childBounds = bounds.get(child.id)!;
    return (
      childBounds.min[1] > cutY + 0.14 ||
      (child.kind !== "detail" && child.position[1] > cutY + 0.35)
    );
  };

  // Construct load-bearing relationships against the *original* undamaged
  // assembly: a failed column cannot simply disappear from the dependency
  // graph when the next support check runs.
  const parents = new Map<string, string[]>();
  for (const part of parts) {
    if (part.kind === "foundation") continue;
    const a = bounds.get(part.id)!;
    if (a.min[1] <= GROUND_CLEARANCE) continue;

    const vertical = parts.filter((candidate) => {
      if (candidate.id === part.id || !isStructure(candidate)) return false;
      const b = bounds.get(candidate.id)!;
      if (candidate.position[1] >= part.position[1] - 0.12) return false;
      const gap = a.min[1] - b.max[1];
      if (gap < -0.38 || gap > 0.54) return false;
      const intersectionX =
        Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
      const intersectionZ =
        Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
      const spanX = Math.min(a.max[0] - a.min[0], b.max[0] - b.min[0]);
      const spanZ = Math.min(a.max[2] - a.min[2], b.max[2] - b.min[2]);
      return (
        intersectionX >= Math.min(0.12, spanX * 0.25) &&
        intersectionZ >= Math.min(0.12, spanZ * 0.25)
      );
    });

    // Secondary trim and windows are connected to their walls, not merely
    // standing on the ground. Where a direct bearing anchor exists it wins;
    // otherwise look for an intersecting structural frame near the element.
    const anchors = vertical.length
      ? vertical
      : part.kind === "window" ||
          part.kind === "door" ||
          part.kind === "detail" ||
          isDecorativeBeam(part)
        ? parts.filter(
            (candidate) =>
              isStructure(candidate) &&
              candidate.id !== part.id &&
              partsTouch(part, candidate),
          )
        : [];
    if (anchors.length) parents.set(part.id, anchors.map((p) => p.id));
  }

  const newlyReleased = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const part of parts) {
      if (released.has(part.id) || part.kind === "foundation") continue;
      const original = parents.get(part.id);
      if (!original?.length) continue;
      const lost = original.filter((id) =>
        isParentLostForPart(id, part),
      ).length;
      const threshold =
        part.kind === "roof" || part.kind === "slab" || part.kind === "beam"
          ? 0.45
          : 0.55;
      if (lost === 0 || lost / original.length < threshold) continue;
      released.add(part.id);
      newlyReleased.add(part.id);
      changed = true;
    }
  }
  // "Torn-edge" failure: when a bay drops, a narrow band of immediately
  // neighboring masonry can crack and peel away even while a distant cross
  // wall still supplies a mathematical path to the ground. Do this once
  // against the original unsupported bay, not recursively, or the whole
  // district-sized wall plane would unravel from a single impact.
  const tornEdgeLimit = 12;
  let edgeReleased = 0;
  for (const part of parts) {
    if (edgeReleased >= tornEdgeLimit) break;
    if (released.has(part.id) || part.kind !== "wall" || part.position[1] < 2.5)
      continue;
    const nearFailedBay = alreadyUnsupported.filter(
      (unstable) =>
        unstable.kind === "wall" &&
        Math.abs(unstable.position[1] - part.position[1]) < 2.5 &&
        Math.abs(unstable.position[0] - part.position[0]) < 3.1 &&
        Math.abs(unstable.position[2] - part.position[2]) < 1.0 &&
        partsTouch(part, unstable),
    );
    if (nearFailedBay.length < 2) continue;
    const immediateBelow = parts.filter(
      (candidate) =>
        candidate.id !== part.id &&
        isStructure(candidate) &&
        candidate.position[1] < part.position[1] - 0.12 &&
        hasVerticalLoadPath(part, candidate),
    );
    if (!immediateBelow.length) continue;
    const lost = immediateBelow.filter((candidate) =>
      isParentLostForPart(candidate.id, part),
    ).length;
    if (lost === 0 || lost / immediateBelow.length < 0.2) continue;
    released.add(part.id);
    newlyReleased.add(part.id);
    edgeReleased++;
  }
  return parts.filter((part) => newlyReleased.has(part.id));
}
