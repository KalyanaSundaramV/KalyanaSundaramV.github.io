import type {
  DebrisDescriptor, DebrisShape, DetailBudget, FractureMaterial, FracturePart, FractureCell,
  VolumeLedger, Vec3, ToolId,
} from "./types";
import { clamp, hash, localToWorld, vecLocal } from "./math";
import { RubbleArchive } from "./rubbleArchive";
import { slabFragmentSize } from "./fragmentProportions";
import { debrisShapeVolume, debrisShapeTriangles } from "./debrisShapes";
import { getChipProfile } from "./chips";
import { fragmentFlightPose, fragmentsOverlap, toolFragmentVelocity,
  MAX_ADMISSIONS_PER_FRAME, MAX_ADMISSION_CHECKS_PER_FRAME, MAX_ADMISSION_WAIT_SECONDS } from "./fragmentMotion";

export interface DebrisMotion {
  mode: "blast" | "impact" | "gravity";
  origin?: Vec3;
  tool?: ToolId;
}

export const DEBRIS_LIMITS: Record<DetailBudget, {
  activeBodies: number; visibleInstances: number; collidersPerPart: number; physicsSeconds: number;
}> = {
  low: { activeBodies: 14, visibleInstances: 160, collidersPerPart: 22, physicsSeconds: 5 },
  medium: { activeBodies: 40, visibleInstances: 480, collidersPerPart: 52, physicsSeconds: 9 },
  high: { activeBodies: 88, visibleInstances: 1100, collidersPerPart: 100, physicsSeconds: 14 },
};

const retainedFraction: Record<FractureMaterial, number> = {
  brick: 0.78, concrete: 0.82, "reinforced-concrete": 0.86,
  steel: 0.97, glass: 0.63, plaster: 0.36, wood: 0.92,
  stone: 0.84, tile: 0.69,
};
// Compute immutable shape data once, not once per chip.
const ALL_SHAPES: readonly DebrisShape[] = ["wedge", "splinter", "shard", "chunk", "slab"];
const SHAPE_VOLUMES = Object.fromEntries(
  ALL_SHAPES.map((shape) => [shape, debrisShapeVolume(shape)]),
) as Record<DebrisShape, number>;
const SHAPE_EXTENTS = Object.fromEntries(
  ALL_SHAPES.map(shape => {
    const extent: Vec3 = [0, 0, 0];
    for (const triangle of debrisShapeTriangles(shape)) for (const point of triangle)
      for (let axis = 0; axis < 3; axis++) extent[axis] = Math.max(extent[axis], Math.abs(point[axis]));
    return [shape, extent];
  }),
) as Record<DebrisShape, Vec3>;

export function solidFraction(material: FractureMaterial): number {
  return retainedFraction[material];
}

/** Produces a volume-conserving set of angular shards, masonry chunks, and flat slab fragments. */
export function describeDebris(
  part: FracturePart,
  cells: { cell: FractureCell; volume: number }[],
  axes: { u: 0 | 1 | 2; v: 0 | 1 | 2; thickness: 0 | 1 | 2 },
  solidVolume: number,
  countLimit: number,
  event: number,
  direction: Vec3,
  motion?: DebrisMotion,
): DebrisDescriptor[] {
  if (solidVolume <= 1e-9 || cells.length === 0) return [];
  const count = Math.max(1, Math.min(countLimit, Math.ceil(solidVolume / 0.065) + 2));
  const sumWeights = Array.from({ length: count }, (_, i) =>
    0.65 + 0.7 * hash(`${part.id}:${event}:mass:${i}`));
  const totalWeight = sumWeights.reduce((a, b) => a + b, 0);
  const material = part.material;
  const flatSlab = Boolean(motion && (part.kind === "slab" || part.kind === "roof") &&
    (material === "concrete" || material === "reinforced-concrete" || material === "stone"));
  const cellTotal = cells.reduce((a, c) => a + c.volume, 0);
  const norm = Math.hypot(...direction) || 1;
  let assignedVolume = 0;
  let cursor = 0, cumulative = cells[0].volume;
  const chipProfiles = new Map<string, ReturnType<typeof getChipProfile>>();
  return sumWeights.map((weight, index) => {
    const volume = index === count - 1
      ? solidVolume - assignedVolume
      : solidVolume * weight / totalWeight;
    assignedVolume += volume;
    const baseShape: DebrisShape = material === "wood" || material === "steel"
      ? "splinter"
      : material === "glass" || material === "tile"
        ? "shard"
        : flatSlab
          ? "slab"
          : motion
            ? (index % 3 === 2 ? "wedge" : "chunk")
            : "wedge";
    // Industrial: one sample per weighted stratum, rather than repeated random
    // picks from the same cells. Legacy scenes retain their sampling pattern.
    let selected = cells[cells.length - 1].cell;
    if (motion) {
      const sample = (index + 0.2 + 0.6 * hash(`${part.id}:${event}:cell:${index}`)) / count * cellTotal;
      while (cursor < cells.length - 1 && sample > cumulative) {
        cursor++;
        cumulative += cells[cursor].volume;
      }
      selected = cells[cursor].cell;
    } else {
      let select = hash(`${part.id}:${event}:cell:${index}`) * cellTotal;
      for (const { cell, volume: amount } of cells) {
        select -= amount;
        if (select <= 0) { selected = cell; break; }
      }
    }
    const spread = Math.sqrt(selected.area);
    let u = selected.center[0] + (hash(`${event}:u:${index}`) - 0.5) * spread * 0.45;
    let v = selected.center[1] + (hash(`${event}:v:${index}`) - 0.5) * spread * 0.45;
    let depth = (hash(`${event}:d:${index}`) - 0.5) * part.scale[axes.thickness];
    const sizeRoot = Math.cbrt(volume / Math.max(1e-7, SHAPE_VOLUMES[baseShape]));
    const stretch = baseShape === "splinter" ? 2.4 : baseShape === "shard" ? 1.65 : baseShape === "chunk" ? 1.24 : 1.15;
    const size: Vec3 = flatSlab ? slabFragmentSize(sizeRoot, part.scale[axes.thickness])
      : [sizeRoot * stretch, sizeRoot / Math.sqrt(stretch), sizeRoot / Math.sqrt(stretch)];
    const extent = SHAPE_EXTENTS[baseShape];
    const radius = Math.hypot(extent[0] * size[0], extent[1] * size[1], extent[2] * size[2]);
    if (motion) {
      if (selected.stage !== "removed" && selected.scar) {
        u = selected.scar.center[0];
        v = selected.scar.center[1];
        if (!chipProfiles.has(selected.id)) chipProfiles.set(selected.id, getChipProfile(selected));
        const profile = chipProfiles.get(selected.id);
        const thickness = part.scale[axes.thickness];
        const cavityDepth = Math.min(profile?.depth ?? 0, thickness);
        const normalExtent = flatSlab ? extent[1] * size[1] : radius * 0.82;
        const clearance = normalExtent > cavityDepth * 0.5
          ? normalExtent + 0.008 : -cavityDepth * 0.5;
        depth = selected.dentSide * (thickness / 2 + clearance);
      } else {
        u = selected.center[0] + (u - selected.center[0]) * 0.3;
        v = selected.center[1] + (v - selected.center[1]) * 0.3;
        depth *= 0.35;
      }
    }
    const position = localToWorld(part, vecLocal(u, v, depth, axes));
    const strength = clamp(0.75 / Math.max(0.15, sizeRoot), 0.3, 2);
    const impulse: Vec3 = [
      direction[0] / norm * strength + (hash(`${event}:ix:${index}`) - 0.5) * 0.6,
      direction[1] / norm * strength + 0.65,
      direction[2] / norm * strength + (hash(`${event}:iz:${index}`) - 0.5) * 0.6,
    ];
    let launchDirection: Vec3 = motion?.mode === "blast" && motion.origin
      ? [position[0] - motion.origin[0], position[1] - motion.origin[1], position[2] - motion.origin[2]]
      : direction;
    if (motion?.tool === "hammer") {
      const outside = localToWorld(part, vecLocal(0, 0, selected.dentSide, axes));
      launchDirection = [outside[0] - part.position[0], outside[1] - part.position[1],
        outside[2] - part.position[2]];
    }
    const launchVelocity = motion
      ? toolFragmentVelocity(launchDirection, sizeRoot, material, motion.mode, motion.tool)
      : undefined;
    return {
      ...(launchVelocity ? { launchVelocity, spawnRadius: radius, releaseOriginY: position[1] } : {}),
      id: `${part.id}:debris:${event}:${index}`, partId: part.id,
      shape: baseShape, material, position, size, impulse, volume,
      rotation: flatSlab
        ? [part.rotation[0] + (hash(`${event}:rx:${index}`) - 0.5) * 0.24,
           part.rotation[1] + hash(`${event}:ry:${index}`) * Math.PI,
           part.rotation[2] + (hash(`${event}:rz:${index}`) - 0.5) * 0.24]
        : [
          (hash(`${event}:rx:${index}`) - 0.5) * 1.2,
          hash(`${event}:ry:${index}`) * Math.PI,
          (hash(`${event}:rz:${index}`) - 0.5) * 0.8,
        ],
    };
  });
}

/**
 * Physics/instance pool, independent from React and from the structural graph.
 * Every descriptor always counts as generated debris, even when evicted due to LOD.
 * Body ownership is capped globally, not per destructible part.
 */
export interface DebrisSupportLink {
  partId: string;
  revision?: number;
  y?: number;
}

export interface DebrisSupportBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const GROUND_SUPPORT_HEIGHT = 0.45;
export const MAX_REACTIVATED_BODIES_PER_EVENT = 12;

export class DebrisPool {
  private entries = new Map<string, {
    descriptor: DebrisDescriptor; remainingPhysics: number; settled?: Vec3;
    support?: DebrisSupportLink;
    flight?: { startTime: number; velocity: Vec3 };
    pending?: boolean;
    lastPose?: { position: Vec3; velocity: Vec3 };
  }>();
  private readonly archive = new RubbleArchive();
  private revision = 0;
  private elapsed = 0;
  private admissionFallbacks = 0;
  constructor(public budget: DetailBudget = "medium", public readonly gravityFirst = false) {}
  get visualTime() { return this.elapsed; }

  /** Sample from an existing physics body; never trigger a React update. */
  rememberPose(id: string, position: { x: number; y: number; z: number },
    velocity: { x: number; y: number; z: number }): void {
    if (!this.gravityFirst) return;
    const entry = this.entries.get(id);
    if (!entry || entry.remainingPhysics <= 0) return;
    if (entry.lastPose) {
      entry.lastPose.position[0] = position.x; entry.lastPose.position[1] = position.y; entry.lastPose.position[2] = position.z;
      entry.lastPose.velocity[0] = velocity.x; entry.lastPose.velocity[1] = velocity.y; entry.lastPose.velocity[2] = velocity.z;
    } else entry.lastPose = { position: [position.x, position.y, position.z],
      velocity: [velocity.x, velocity.y, velocity.z] };
  }

  private retirePhysics(entry: {
    descriptor: DebrisDescriptor; remainingPhysics: number; settled?: Vec3;
    flight?: { startTime: number; velocity: Vec3 };
    pending?: boolean;
    lastPose?: { position: Vec3; velocity: Vec3 };
  }): void {
    entry.remainingPhysics = 0;
    if (entry.pending) {
      entry.pending = false;
      return;
    }
    if (!this.gravityFirst || entry.settled) return;
    if (entry.lastPose) {
      entry.descriptor = { ...entry.descriptor, position: entry.lastPose.position };
      entry.flight = { startTime: this.elapsed, velocity: entry.lastPose.velocity };
    } else {
      entry.flight = { startTime: this.elapsed, velocity: entry.descriptor.launchVelocity ?? [0, 0, 0] };
    }
  }
  get limits() { return DEBRIS_LIMITS[this.budget]; }
  setBudget(budget: DetailBudget): void {
    if (this.budget === budget) return;
    this.budget = budget;
    if (this.gravityFirst) {
      const active = [...this.entries.values()].filter(e => e.remainingPhysics > 0);
      for (let i = this.limits.activeBodies; i < active.length; i++) this.retirePhysics(active[i]);
    }
    this.trim();
    this.revision++;
  }
  add(debris: readonly DebrisDescriptor[]): void {
    let available = this.gravityFirst
      ? this.limits.activeBodies - this.reservedBodyCount
      : Infinity;
    const ordered = this.gravityFirst ? [...debris].sort((a, b) => b.volume - a.volume) : debris;
    for (const descriptor of ordered) {
      const previous = this.entries.get(descriptor.id);
      if (previous && this.gravityFirst && previous.remainingPhysics > 0) available++;
      this.entries.delete(descriptor.id);
      const active = available > 0;
      if (active) available--;
      const pending = this.gravityFirst && active && descriptor.spawnRadius !== undefined;
      this.entries.set(descriptor.id, {
        descriptor, remainingPhysics: active ? this.limits.physicsSeconds : 0,
        ...(pending ? { pending: true } : {}),
        ...(this.gravityFirst && (!active || pending) ? {
          flight: { startTime: this.elapsed, velocity: descriptor.launchVelocity ?? [0, 0, 0] }
        } : {}),
      });
    }
    this.trim();
    if (debris.length) this.revision++;
  }
  private trim() {
    while (this.entries.size > this.limits.visibleInstances) {
      let oldest = this.entries.keys().next().value;
      if (this.gravityFirst) {
        let fallback: string | undefined;
        for (const [id, entry] of this.entries) {
          if (entry.remainingPhysics > 0) continue;
          fallback ??= id;
          if (entry.settled || !entry.flight || fragmentFlightPose(entry.descriptor.position,
            entry.descriptor.size, entry.flight.velocity, this.elapsed - entry.flight.startTime).landed) {
            oldest = id; fallback = undefined; break;
          }
        }
        if (fallback) oldest = fallback;
      }
      if (!oldest) break;
      if (this.gravityFirst) {
        const entry = this.entries.get(oldest);
        if (entry) {
          const piece = entry.descriptor;
          const rest: Vec3 = entry.settled ?? (entry.flight
            ? fragmentFlightPose(piece.position, piece.size, entry.flight.velocity, 1e4).position
            : [piece.position[0], Math.max(0.035, piece.size[1] * 0.35), piece.position[2]]);
          this.archive.add(piece, rest);
        }
      }
      this.entries.delete(oldest);
    }
  }
  tick(seconds: number, canAdmit?: (descriptor: DebrisDescriptor) => boolean): boolean {
    let changed = false;
    const dt = Number.isFinite(seconds) ? clamp(seconds, 0, 0.25) : 0;
    if (dt <= 0) return false;
    if (this.gravityFirst) this.elapsed += dt;
    let checks = 0;
    const admitted: DebrisDescriptor[] = [];
    for (const entry of this.entries.values()) {
      if (entry.remainingPhysics <= 0) continue;
      if (entry.pending && entry.flight) {
        const age = this.elapsed - entry.flight.startTime;
        if (age > MAX_ADMISSION_WAIT_SECONDS) {
          this.admissionFallbacks++;
          this.retirePhysics(entry);
          changed = true;
          continue;
        }
        if (admitted.length >= MAX_ADMISSIONS_PER_FRAME ||
            checks >= MAX_ADMISSION_CHECKS_PER_FRAME) continue;
        checks++;
        const pose = fragmentFlightPose(entry.descriptor.position, entry.descriptor.size,
          entry.flight.velocity, age);
        if (pose.landed) {
          this.admissionFallbacks++;
          this.retirePhysics(entry);
          changed = true;
          continue;
        }
        const candidate = { ...entry.descriptor, position: pose.position, launchVelocity: pose.velocity };
        if (admitted.some(other => fragmentsOverlap(candidate, other)) ||
            (canAdmit && !canAdmit(candidate))) continue;
        entry.descriptor = candidate;
        entry.pending = false;
        entry.flight = undefined;
        admitted.push(candidate);
        changed = true;
        continue;
      }
      const before = entry.remainingPhysics;
      entry.remainingPhysics = Math.max(0, before - dt);
      if (entry.remainingPhysics === 0) {
        this.retirePhysics(entry);
        changed = true;
      }
    }
    if (changed) this.revision++;
    return changed;
  }
  settle(id: string, worldPosition: Vec3, rotation?: Vec3, support?: DebrisSupportLink): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.settled = [...worldPosition];
    entry.support = support
      ? { ...support, y: worldPosition[1] }
      : {
          partId: worldPosition[1] <= GROUND_SUPPORT_HEIGHT ? "__ground__" : "__elevated__",
          y: worldPosition[1],
        };
    if (rotation) entry.descriptor = { ...entry.descriptor, rotation: [...rotation] };
    entry.flight = undefined;
    entry.pending = false;
    entry.remainingPhysics = 0;
    this.revision++;
  }
  /**
   * Invalidates settled or archived rubble resting on a fractured/removed part
   * or inside a dirty elevated support region so debris never floats in midair.
   * Reactivates a bounded physics budget and transitions overflow pieces into
   * smooth gravity-driven flight down to the next valid surface/ground.
   */
  invalidateSupport(
    partId: string,
    bounds?: DebrisSupportBounds,
    newRevision?: number,
  ): number {
    let available = this.gravityFirst
      ? Math.min(
          MAX_REACTIVATED_BODIES_PER_EVENT,
          Math.max(0, this.limits.activeBodies - this.reservedBodyCount),
        )
      : Math.min(MAX_REACTIVATED_BODIES_PER_EVENT, this.limits.activeBodies);
    let invalidated = 0;
    const pad = 0.35;
    for (const entry of this.entries.values()) {
      if (!entry.settled) continue;
      const [sx, sy, sz] = entry.settled;
      const linkedToPart = entry.support?.partId === partId &&
        (newRevision === undefined || entry.support.revision !== newRevision);
      const aboveGroundInRegion = Boolean(
        bounds &&
        sy > GROUND_SUPPORT_HEIGHT &&
        sx >= bounds.minX - pad && sx <= bounds.maxX + pad &&
        sz >= bounds.minZ - pad && sz <= bounds.maxZ + pad &&
        sy >= bounds.minY - 0.25,
      );
      if (!linkedToPart && !aboveGroundInRegion) continue;
      if (sy <= GROUND_SUPPORT_HEIGHT && !linkedToPart) continue;
      const dropOrigin: Vec3 = [sx, Math.max(sy, entry.descriptor.size[1] * 0.35), sz];
      entry.descriptor = {
        ...entry.descriptor,
        position: dropOrigin,
        releaseOriginY: dropOrigin[1],
        launchVelocity: [0, -0.35, 0],
      };
      entry.settled = undefined;
      entry.support = undefined;
      entry.lastPose = undefined;
      if (available > 0) {
        available--;
        entry.remainingPhysics = Math.min(this.limits.physicsSeconds, 5);
        entry.pending = false;
        entry.flight = undefined;
      } else {
        entry.remainingPhysics = 0;
        entry.pending = false;
        entry.flight = { startTime: this.elapsed, velocity: [0, -0.35, 0] };
      }
      invalidated++;
    }
    const archivedInvalidated = this.archive.invalidateSupport(partId, bounds);
    if (invalidated > 0 || archivedInvalidated > 0) {
      this.revision++;
    }
    return invalidated + archivedInvalidated;
  }
  invalidateRegion(bounds: DebrisSupportBounds): number {
    return this.invalidateSupport("__region__", bounds);
  }
  clear(partId?: string): void {
    this.archive.clear(partId);
    if (partId) {
      for (const [id, entry] of this.entries)
        if (entry.descriptor.partId === partId) this.entries.delete(id);
    } else {
      this.entries.clear();
      this.elapsed = 0;
      this.admissionFallbacks = 0;
    }
    if (this.entries.size === 0) this.admissionFallbacks = 0;
    this.revision++;
  }
  getRevision() { return this.revision; }
  snapshot(): { active: DebrisDescriptor[]; passive: DebrisDescriptor[]; volume: number } {
    const entries = [...this.entries.values()];
    const potential = entries.filter((x) => x.remainingPhysics > 0 && !x.pending);
    if (!this.gravityFirst) potential.sort((a, b) => b.descriptor.volume - a.descriptor.volume);
    const active = potential.slice(0, this.limits.activeBodies).map((e) => e.descriptor);
    const activeIds = new Set(active.map((d) => d.id));
    const passive = entries.filter((e) => !activeIds.has(e.descriptor.id)).map((e) => {
      const d = e.descriptor;
      if (this.gravityFirst && e.flight && !e.settled) {
        return { ...d, visualFlight: e.flight, pendingPhysical: e.pending === true };
      }
      const position: Vec3 = e.settled ??
        [d.position[0], Math.max(d.size[1] * 0.35, 0.035), d.position[2]];
      return { ...d, position };
    });
    if (this.gravityFirst) passive.push(...this.archive.snapshot());
    return {
      active, passive,
      volume: entries.reduce((sum, e) => sum + e.descriptor.volume, 0) + this.archive.volume(),
    };
  }
  private get reservedBodyCount() {
    let count = 0;
    for (const entry of this.entries.values()) if (entry.remainingPhysics > 0) count++;
    return count;
  }
  get activeBodyCount() {
    let count = 0;
    for (const entry of this.entries.values()) {
      if (entry.remainingPhysics > 0 && !entry.pending && ++count >= this.limits.activeBodies) break;
    }
    return count;
  }
  get pendingBodyCount() { return this.reservedBodyCount - this.activeBodyCount; }
  get admissionFallbackCount() { return this.admissionFallbacks; }
  get visibleInstanceCount() { return this.entries.size + this.archive.count; }
  get archivedInstanceCount() { return this.archive.count; }
  visibleVolume(partId?: string): number {
    let volume = 0;
    for (const { descriptor } of this.entries.values()) {
      if (!partId || descriptor.partId === partId) volume += descriptor.volume;
    }
    return volume + this.archive.volume(partId);
  }
}

export function emptyLedger(): VolumeLedger {
  return {
    originalVolume: 0, removedVolume: 0, survivingVolume: 0,
    generatedDebrisVolume: 0, visibleDebrisVolume: 0, dustVolume: 0,
  };
}
