import type { DebrisDescriptor, DebrisShape, FractureMaterial, Vec3 } from "./types";
import { debrisShapeVolume } from "./debrisShapes";
import { hash } from "./math";

type Contribution = { volume: number; x: number; y: number; z: number };
type Bucket = {
  id: string;
  material: FractureMaterial;
  center: Vec3;
  parts: Map<string, Contribution>;
  volume: number;
};

const SHAPE_VOLUMES: Record<DebrisShape, number> = {
  wedge: debrisShapeVolume("wedge"),
  splinter: debrisShapeVolume("splinter"),
  shard: debrisShapeVolume("shard"),
  chunk: debrisShapeVolume("chunk"),
  slab: debrisShapeVolume("slab"),
};

export const MAX_RUBBLE_BUCKETS = 36;
export const PIECES_PER_RUBBLE_BUCKET = 5;

function archiveShapeFor(material: FractureMaterial, index: number): DebrisShape {
  if (material === "wood" || material === "steel") return "splinter";
  if (material === "glass" || material === "tile") return "shard";
  if (material === "concrete" || material === "reinforced-concrete") {
    return index % 2 === 0 ? "slab" : "chunk";
  }
  return index % 3 === 2 ? "slab" : "chunk";
}

/**
 * Aggregates retired passive debris into grounded clusters of irregular angular
 * masonry chunks and flatter concrete slab fragments (never uniform giant pyramids).
 * Visual-only approximation of accumulated solid volume — zero Rapier bodies.
 */
export class RubbleArchive {
  private buckets = new Map<string, Bucket>();
  private cached: DebrisDescriptor[] | null = null;
  private readonly cellSize = 2.6;
  private sequence = 0;

  add(piece: DebrisDescriptor, rest: Vec3): void {
    if (!(piece.volume > 0) || !rest.every(Number.isFinite)) return;
    const x = Math.floor(rest[0] / this.cellSize);
    const z = Math.floor(rest[2] / this.cellSize);
    const key = `${piece.material}:${x}:${z}`;
    let bucket = this.buckets.get(key);
    if (!bucket && this.buckets.size >= MAX_RUBBLE_BUCKETS) {
      let best = Infinity;
      for (const candidate of this.buckets.values()) {
        if (candidate.material !== piece.material) continue;
        const d = (candidate.center[0] - rest[0]) ** 2 + (candidate.center[2] - rest[2]) ** 2;
        if (d < best) { best = d; bucket = candidate; }
      }
      if (!bucket) {
        let first: Bucket | undefined, second: Bucket | undefined, bestPair = Infinity;
        const list = [...this.buckets.values()];
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          if (list[i].material !== list[j].material) continue;
          const d = (list[i].center[0] - list[j].center[0]) ** 2 +
            (list[i].center[2] - list[j].center[2]) ** 2;
          if (d < bestPair) { bestPair = d; first = list[i]; second = list[j]; }
        }
        if (first && second) {
          for (const [part, c] of second.parts) {
            const old = first.parts.get(part);
            if (old) { old.volume += c.volume; old.x += c.x; old.y += c.y; old.z += c.z; }
            else first.parts.set(part, { ...c });
          }
          for (const [k, b] of this.buckets) if (b === second) { this.buckets.delete(k); break; }
          this.recompute(first);
        } else return;
      }
    }
    if (!bucket) {
      bucket = {
        id: `archived-rubble:${++this.sequence}`,
        material: piece.material,
        center: [...rest],
        parts: new Map(),
        volume: 0,
      };
      this.buckets.set(key, bucket);
    }
    const v = piece.volume;
    const old = bucket.parts.get(piece.partId);
    if (old) { old.volume += v; old.x += rest[0] * v; old.y += rest[1] * v; old.z += rest[2] * v; }
    else bucket.parts.set(piece.partId, { volume: v, x: rest[0] * v, y: rest[1] * v, z: rest[2] * v });
    this.recompute(bucket);
    this.cached = null;
  }

  private recompute(bucket: Bucket) {
    let v = 0, x = 0, y = 0, z = 0;
    for (const c of bucket.parts.values()) { v += c.volume; x += c.x; y += c.y; z += c.z; }
    bucket.volume = v;
    if (v > 0) bucket.center = [x / v, y / v, z / v];
  }

  invalidateSupport(
    partId: string,
    bounds?: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
  ): number {
    let changed = 0;
    const pad = 0.45;
    for (const bucket of this.buckets.values()) {
      const elevated = bucket.center[1] > 0.45;
      const inRegion = Boolean(
        bounds &&
        bucket.center[0] >= bounds.minX - pad && bucket.center[0] <= bounds.maxX + pad &&
        bucket.center[2] >= bounds.minZ - pad && bucket.center[2] <= bounds.maxZ + pad &&
        bucket.center[1] >= bounds.minY - 0.25,
      );
      if (elevated && (inRegion || bucket.parts.has(partId))) {
        for (const c of bucket.parts.values()) {
          c.y = Math.min(c.y, 0.12 * c.volume);
        }
        this.recompute(bucket);
        changed++;
      }
    }
    if (changed > 0) this.cached = null;
    return changed;
  }

  clear(partId?: string) {
    if (!partId) { this.buckets.clear(); this.sequence = 0; }
    else for (const [key, bucket] of this.buckets) {
      bucket.parts.delete(partId);
      if (!bucket.parts.size) this.buckets.delete(key);
      else this.recompute(bucket);
    }
    this.cached = null;
  }

  volume(partId?: string) {
    let total = 0;
    for (const bucket of this.buckets.values())
      total += partId ? (bucket.parts.get(partId)?.volume ?? 0) : bucket.volume;
    return total;
  }

  get count() { return this.buckets.size * PIECES_PER_RUBBLE_BUCKET; }

  snapshot(): DebrisDescriptor[] {
    if (this.cached) return this.cached;
    const result: DebrisDescriptor[] = [];
    // Deterministic volume shares across the 5 pieces: larger core slabs + smaller surrounding chunks.
    const shares = [0.27, 0.23, 0.20, 0.17, 0.13];
    for (const b of this.buckets.values()) {
      let remaining = b.volume;
      for (let i = 0; i < PIECES_PER_RUBBLE_BUCKET; i++) {
        const volume = i === PIECES_PER_RUBBLE_BUCKET - 1 ? remaining : b.volume * shares[i];
        remaining = Math.max(0, remaining - volume);
        const shape = archiveShapeFor(b.material, i);
        const unitVol = Math.max(1e-8, SHAPE_VOLUMES[shape]);
        const root = Math.cbrt(volume / unitVol);
        const aspect = 0.78 + hash(`${b.id}:asp:${i}`) * 0.56;
        // Keep archived concrete/brick pieces realistically flat and grounded
        // rather than tall tent-like pyramids.
        let sx: number, sy: number, sz: number;
        if (shape === "slab") {
          sy = Math.min(0.36, Math.max(0.08, root * 0.42));
          const lat = Math.min(1.35, Math.sqrt((root * root * root) / Math.max(0.06, sy)));
          sx = lat * aspect;
          sz = lat / aspect;
        } else if (shape === "splinter") {
          sy = Math.min(0.24, Math.max(0.06, root * 0.45));
          sx = Math.min(1.45, Math.max(0.18, root * 1.65));
          sz = Math.min(0.38, Math.max(0.08, root * 0.58));
        } else {
          sy = Math.min(0.46, Math.max(0.09, root * 0.56));
          const lat = Math.min(1.12, Math.sqrt((root * root * root) / Math.max(0.07, sy)));
          sx = lat * (0.85 + hash(`${b.id}:wx:${i}`) * 0.32);
          sz = lat * (0.82 + hash(`${b.id}:wz:${i}`) * 0.34);
        }
        const angle = i * 2.39996323 + hash(`${b.id}:ang:${i}`) * 0.9;
        const ring = i === 0 ? 0.14 : (0.34 + 0.19 * i) * Math.min(1.15, Math.max(0.45, Math.max(sx, sz)));
        const px = b.center[0] + Math.cos(angle) * ring;
        const pz = b.center[2] + Math.sin(angle) * ring;
        // Central pieces rest slightly higher on the rubble bed; outer pieces sit flush on street.
        const bedLift = i < 2 ? Math.min(0.18, Math.cbrt(b.volume) * 0.09) : 0;
        const py = Math.max(0.04, sy * 0.34 + bedLift);
        const tiltX = (hash(`${b.id}:tx:${i}`) - 0.5) * (shape === "slab" ? 0.24 : 0.48);
        const tiltZ = (hash(`${b.id}:tz:${i}`) - 0.5) * (shape === "slab" ? 0.24 : 0.48);
        const yaw = hash(`${b.id}:yaw:${i}`) * Math.PI * 2;
        result.push({
          id: `${b.id}:${i}`,
          partId: b.id,
          shape,
          material: b.material,
          volume,
          size: [sx, sy, sz],
          position: [px, py, pz],
          rotation: [tiltX, yaw, tiltZ],
          impulse: [0, 0, 0],
        });
      }
    }
    this.cached = result;
    return result;
  }
}
