import type { BuildingPartSpec } from '../../../lib/destruction';
import type { ClusterReleasePlan, Vec3 } from './types';

export interface CompoundMemberSpec {
  readonly part: BuildingPartSpec;
  readonly localPosition: Vec3;
  readonly halfExtents: Vec3;
  readonly mass: number;
}

export interface CompoundClusterSpec {
  readonly id: string;
  readonly centerOfMass: Vec3;
  readonly totalMass: number;
  readonly reason: ClusterReleasePlan['reason'];
  readonly toppleDirection: readonly [number, number] | null;
  readonly pivot: readonly [number, number] | null;
  readonly members: readonly CompoundMemberSpec[];
  readonly boundingRadius: number;
}

export interface SecondaryImpactOutcome {
  readonly shouldDamageTarget: boolean;
  readonly energy: number;
  readonly radius: number;
  readonly shouldSplitCluster: boolean;
}

const STRUCTURAL_KINDS = new Set<BuildingPartSpec['kind']>([
  'wall', 'column', 'beam', 'slab', 'roof', 'foundation',
]);

const DENSITY_MAP: Record<BuildingPartSpec['material'], number> = {
  concrete: 32,
  steel: 21,
  brick: 28,
  wood: 13,
  glass: 12,
  stone: 35,
  tile: 19,
};

const MATERIAL_IMPACT_THRESHOLD: Record<BuildingPartSpec['material'], number> = {
  glass: 12,
  wood: 45,
  tile: 38,
  brick: 75,
  concrete: 110,
  stone: 125,
  steel: 180,
};

export const MAX_SECONDARY_IMPACTS_PER_TICK = 4;

/**
 * Converts a StructuralEngine `ClusterReleasePlan` into one or more coherent
 * compound rigid-body specs grouped by storey elevation when oversized, so
 * connected building sections rotate and topple as intact compound assemblies
 * around their true combined center of mass.
 */
export function buildCompoundClusterSpecs(
  plan: ClusterReleasePlan,
  partsById: ReadonlyMap<string, BuildingPartSpec>,
  maxMembersPerBody = 22,
  sessionTag = 'c',
): CompoundClusterSpec[] {
  const structuralMembers: BuildingPartSpec[] = [];
  for (const id of plan.memberIds) {
    const part = partsById.get(id);
    if (!part) continue;
    if (STRUCTURAL_KINDS.has(part.kind)) structuralMembers.push(part);
  }
  if (structuralMembers.length < 2) return [];

  // Partition very large multi-storey sections by floor level so each storey
  // section stays cohesive while keeping compound collider counts bounded.
  const buckets: BuildingPartSpec[][] = [];
  if (structuralMembers.length <= maxMembersPerBody) {
    buckets.push(structuralMembers);
  } else {
    const byLevel = new Map<number, BuildingPartSpec[]>();
    for (const part of structuralMembers) {
      const list = byLevel.get(part.level) ?? [];
      list.push(part);
      byLevel.set(part.level, list);
    }
    const levels = [...byLevel.keys()].sort((a, b) => a - b);
    let current: BuildingPartSpec[] = [];
    for (const lvl of levels) {
      const group = byLevel.get(lvl)!;
      if (current.length > 0 && current.length + group.length > maxMembersPerBody) {
        buckets.push(current);
        current = [];
      }
      if (group.length > maxMembersPerBody) {
        // Sub-chunk spatially along X so left/right wings stay coherent.
        const sorted = [...group].sort((a, b) => a.position[0] - b.position[0] || a.position[2] - b.position[2]);
        for (let i = 0; i < sorted.length; i += maxMembersPerBody) {
          buckets.push(sorted.slice(i, i + maxMembersPerBody));
        }
      } else {
        current.push(...group);
      }
    }
    if (current.length > 0) buckets.push(current);
  }

  const results: CompoundClusterSpec[] = [];
  buckets.forEach((bucket, idx) => {
    if (bucket.length < 2) return;
    let totalMass = 0;
    let cx = 0, cy = 0, cz = 0;
    const masses = bucket.map((part) => {
      const vol = Math.max(0.06, part.scale[0] * part.scale[1] * part.scale[2]);
      const m = vol * (DENSITY_MAP[part.material] ?? 24);
      totalMass += m;
      cx += m * part.position[0];
      cy += m * part.position[1];
      cz += m * part.position[2];
      return m;
    });
    if (totalMass <= 1e-6) return;
    const centerOfMass: Vec3 = [cx / totalMass, cy / totalMass, cz / totalMass];
    let boundingRadius = 0.5;
    const members: CompoundMemberSpec[] = bucket.map((part, i) => {
      const lx = part.position[0] - centerOfMass[0];
      const ly = part.position[1] - centerOfMass[1];
      const lz = part.position[2] - centerOfMass[2];
      const hx = Math.max(0.06, part.scale[0] * 0.46);
      const hy = Math.max(0.06, part.scale[1] * 0.46);
      const hz = Math.max(0.06, part.scale[2] * 0.46);
      const reach = Math.hypot(lx, ly, lz) + Math.hypot(hx, hy, hz);
      if (reach > boundingRadius) boundingRadius = reach;
      return {
        part,
        localPosition: [lx, ly, lz],
        halfExtents: [hx, hy, hz],
        mass: masses[i],
      };
    });
    results.push({
      id: `${sessionTag}:${plan.id}:${idx}`,
      centerOfMass,
      totalMass,
      reason: plan.reason,
      toppleDirection: plan.toppleDirection,
      pivot: plan.pivot,
      members,
      boundingRadius,
    });
  });

  return results;
}

/**
 * Evaluates a physical collision between a falling compound cluster (or heavy
 * structural debris) and a surviving building part or ground surface.
 * Enforces per-tick deduplication and impact caps to prevent feedback loops.
 */
export function evaluateSecondaryImpact(params: {
  sourceBodyId: string;
  targetPartId: string | null;
  targetMaterial?: BuildingPartSpec['material'];
  impactSpeed: number;
  bodyMass: number;
  dropHeight: number;
  tickDedupeSet: Set<string>;
  tickImpactCount: number;
}): SecondaryImpactOutcome {
  const {
    sourceBodyId,
    targetPartId,
    targetMaterial = 'concrete',
    impactSpeed,
    bodyMass,
    dropHeight,
    tickDedupeSet,
    tickImpactCount,
  } = params;

  const kineticMomentum = Math.max(0, bodyMass) * Math.max(0, impactSpeed);
  const shouldSplitCluster =
    dropHeight >= 0.65 && (impactSpeed >= 3.2 || (impactSpeed >= 2.2 && kineticMomentum >= 900));

  if (!targetPartId || tickImpactCount >= MAX_SECONDARY_IMPACTS_PER_TICK) {
    return { shouldDamageTarget: false, energy: 0, radius: 0, shouldSplitCluster };
  }
  const pairKey = `${sourceBodyId}->${targetPartId}`;
  if (tickDedupeSet.has(pairKey)) {
    return { shouldDamageTarget: false, energy: 0, radius: 0, shouldSplitCluster };
  }
  const threshold = MATERIAL_IMPACT_THRESHOLD[targetMaterial] ?? 95;
  // Require real falling speed + momentum above material resistance.
  if (impactSpeed < 1.9 || kineticMomentum < threshold * 1.4) {
    return { shouldDamageTarget: false, energy: 0, radius: 0, shouldSplitCluster };
  }
  tickDedupeSet.add(pairKey);
  const rawEnergy = Math.min(220, Math.max(28, (kineticMomentum / Math.max(1, threshold)) * 22));
  const radius = Math.min(2.4, Math.max(0.85, 0.7 + Math.cbrt(Math.max(1, bodyMass / 250)) * 0.45));
  return {
    shouldDamageTarget: true,
    energy: Math.round(rawEnergy),
    radius,
    shouldSplitCluster,
  };
}

export interface ScheduledTask {
  readonly id: string;
  readonly releaseAtSimTime: number;
  readonly run: () => void;
}

/**
 * Simulation-clock release scheduler. Advances ONLY when simulation playback is
 * active (respecting pause and timeScale) and clears cleanly on reset.
 */
export class SimTickScheduler {
  private simTime = 0;
  private tasks: ScheduledTask[] = [];

  get currentTime() {
    return this.simTime;
  }

  get pendingCount() {
    return this.tasks.length;
  }

  schedule(id: string, delaySeconds: number, run: () => void) {
    const safeDelay = Math.max(0, Number.isFinite(delaySeconds) ? delaySeconds : 0);
    this.tasks.push({
      id,
      releaseAtSimTime: this.simTime + safeDelay,
      run,
    });
    this.tasks.sort((a, b) => a.releaseAtSimTime - b.releaseAtSimTime);
  }

  advance(deltaSeconds: number, playbackRate: number, maxTasks = Infinity): number {
    if (playbackRate <= 0 || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return 0;
    const step = Math.min(0.1, deltaSeconds) * playbackRate;
    this.simTime += step;
    let executed = 0;
    while (executed < maxTasks && this.tasks.length > 0 && this.tasks[0].releaseAtSimTime <= this.simTime) {
      const next = this.tasks.shift()!;
      next.run();
      executed++;
    }
    return executed;
  }

  clear() {
    this.tasks.length = 0;
  }

  reset() {
    this.simTime = 0;
    this.tasks.length = 0;
  }
}
