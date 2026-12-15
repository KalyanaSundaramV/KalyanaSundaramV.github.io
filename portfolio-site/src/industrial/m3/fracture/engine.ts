import type {
  FractureConfig, ImpactRequest, StressRequest, FracturePart, FractureResult,
  PartFractureState, SurvivingCluster, CellDelta, FractureCell, VolumeLedger,
  FractureStructuralPort, FractureListener, FractureEvent, Vec3,
} from "./types";
import { createPartGrid, cellRemovedVolume, stageOf } from "./grid";
import { createScar, isBrittleMaterial } from "./chips";
import { clamp, localToWorld, vecLocal, worldDirToLocal, worldToLocal } from "./math";
import { DebrisPool, describeDebris, emptyLedger, solidFraction, type DebrisMotion } from "./debris";

export const DEFAULT_FRACTURE_CONFIG: FractureConfig = {
  cellSize: 0.48, maxCellsPerPart: 384, maxDebrisPerImpact: 18,
  budget: "medium", seed: 37,
};
const hardness: Record<FracturePart["material"], number> = {
  brick: 1, concrete: 1.58, "reinforced-concrete": 2.45,
  steel: 2.55, glass: 0.38, plaster: 0.36,
  wood: 0.84, stone: 1.64, tile: 0.72,
};
const toolStrength: Record<ImpactRequest["toolId"], number> = {
  hammer: 2.95, "wrecking-ball": 1.85, dynamite: 2.55,
  crusher: 1.85, plasma: 2.35,
};
function toolMaterialFactor(tool: ImpactRequest["toolId"], material: FracturePart["material"]) {
  if (tool === "plasma") return material === "steel" ? 2.8
    : material === "reinforced-concrete" ? 0.82 : 0.92;
  if (tool === "crusher") return material === "concrete" || material === "reinforced-concrete" ? 1.6 : 1;
  if (tool === "dynamite") return material === "glass" ? 1.8 : material === "brick" ? 1.25 : 1.08;
  if (tool === "hammer" && material === "glass") return 1.6;
  return 1;
}
function neighborIndices(index: number, rows: number, columns: number): number[] {
  const r = Math.floor(index / columns), c = index % columns;
  const result = [];
  if (r > 0) result.push(index - columns);
  if (r < rows - 1) result.push(index + columns);
  if (c > 0) result.push(index - 1);
  if (c < columns - 1) result.push(index + 1);
  return result;
}
function components(
  state: PartFractureState, isSelected: (cell: FractureCell) => boolean,
): FractureCell[][] {
  const seen = new Set<number>();
  const result: FractureCell[][] = [];
  for (let index = 0; index < state.cells.length; index++) {
    if (seen.has(index) || !isSelected(state.cells[index])) continue;
    const group: FractureCell[] = [];
    const queue = [index]; seen.add(index);
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i], cell = state.cells[k]; group.push(cell);
      for (const next of neighborIndices(k, state.rows, state.columns)) {
        if (seen.has(next) || !isSelected(state.cells[next])) continue;
        seen.add(next); queue.push(next);
      }
    }
    result.push(group);
  }
  return result;
}
function centroidWorld(state: PartFractureState, cells: readonly FractureCell[]): Vec3 {
  let u = 0, v = 0, total = 0;
  for (const c of cells) {
    const w = c.fullVolume - cellRemovedVolume(c);
    u += c.center[0] * w;
    v += c.center[1] * w;
    total += w;
  }
  if (total <= 1e-9) {
    for (const c of cells) { u += c.center[0]; v += c.center[1]; }
    total = cells.length;
  }
  return localToWorld(state.part, vecLocal(u / total, v / total, 0, state.axes));
}
function survivingComponents(state: PartFractureState): SurvivingCluster[] {
  return components(state, (c) => c.stage !== "removed").map((cells) => ({
    id: `${state.part.id}:cluster:${cells[0].id}`,
    partId: state.part.id,
    cellIds: cells.map((c) => c.id),
    volume: cells.reduce((s, c) => s + c.fullVolume - cellRemovedVolume(c), 0),
    centroidWorld: centroidWorld(state, cells),
  }));
}

export class LocalFractureSystem implements FractureStructuralPort {
  private readonly parts = new Map<string, PartFractureState>();
  private readonly pristineRevisions = new Map<string, number>();
  private serial = 0;
  private readonly listeners = new Set<FractureListener>();
  subscribe(listener: FractureListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private emit(event: FractureEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }
  private generatedDebrisVolume = 0;
  private dustVolume = 0;
  readonly debrisPool: DebrisPool;
  readonly config: FractureConfig;

  constructor(options: Partial<FractureConfig> = {}) {
    this.config = { ...DEFAULT_FRACTURE_CONFIG, ...options };
    this.debrisPool = new DebrisPool(this.config.budget, this.config.gravityFirst === true);
  }
  registerPart(part: FracturePart): void {
    if (this.parts.has(part.id)) throw new Error(`Duplicate fracture part: ${part.id}`);
    if (part.shape !== "box" && part.shape !== "glass")
      throw new Error(`Unsupported fracture shape ${part.shape}: ${part.id}`);
    const state = createPartGrid(part, this.config);
    state.clusters = survivingComponents(state);
    this.parts.set(part.id, state);
    this.pristineRevisions.set(part.id, state.revision);
  }
  registerParts(parts: readonly FracturePart[]): void {
    for (const part of parts) this.registerPart(part);
  }
  hasPart(id: string) { return this.parts.has(id); }
  private required(id: string): PartFractureState {
    const value = this.parts.get(id);
    if (!value) throw new Error(`Fracture part is not registered: ${id}`);
    return value;
  }
  getState(id: string): PartFractureState {
    const state = this.required(id);
    return {
      ...state, part: { ...state.part, position: [...state.part.position],
        rotation: [...state.part.rotation], scale: [...state.part.scale] },
      axes: { ...state.axes },
      cells: state.cells.map((cell) =>
        ({ ...cell, center: [...cell.center], polygon: cell.polygon.map((p) => [...p]),
          scar: cell.scar ? { ...cell.scar, center: [...cell.scar.center] as typeof cell.scar.center } : undefined })),
      clusters: state.clusters.map((c) => ({
        ...c, cellIds: [...c.cellIds], centroidWorld: [...c.centroidWorld],
      })),
    };
  }
  getPartRevision(id: string): number { return this.required(id).revision; }
  isPartPristine(id: string): boolean { return this.required(id).revision === this.pristineRevisions.get(id); }
  /** Read-only scalar for hot selection/release paths; no geometry snapshot. */
  getPartSurvivingVolume(id: string): number { return this.required(id).survivingVolume; }
  getSurvivingClusters(id: string): SurvivingCluster[] {
    return this.required(id).clusters.map(c => ({
      ...c, cellIds: [...c.cellIds], centroidWorld: [...c.centroidWorld],
    }));
  }
  getLedger(partId?: string): VolumeLedger {
    const states = partId ? [this.required(partId)] : [...this.parts.values()];
    const originalVolume = states.reduce((n, s) => n + s.originalVolume, 0);
    const removedVolume = states.reduce((n, s) => n + s.removedVolume, 0);
    const visibleDebrisVolume = this.debrisPool.visibleVolume(partId);
    const ledger = emptyLedger();
    Object.assign(ledger, {
      originalVolume, removedVolume, survivingVolume: originalVolume - removedVolume,
      generatedDebrisVolume: partId
        ? this.generatedByPart.get(partId) ?? 0
        : this.generatedDebrisVolume,
      visibleDebrisVolume,
      dustVolume: partId ? this.partDust.get(partId) ?? 0 : this.dustVolume,
    });
    return ledger;
  }
  private generatedByPart = new Map<string, number>();
  private partDust = new Map<string, number>();

  private finalize(state: PartFractureState,
    previous: Map<string, { volume: number; stage: FractureCell["stage"] }>,
    direction: Vec3, emitDebris = true, motion?: DebrisMotion): FractureResult {
    const beforeVolume = state.removedVolume;
    const changed: CellDelta[] = [];
    const newlyRemovedCells: { cell: FractureCell; volume: number }[] = [];
    const materialDebrisCells: { cell: FractureCell; volume: number }[] = [];
    let newDust = 0, solid = 0;
    const fraction = solidFraction(state.part.material);
    for (const cell of state.cells) {
      const old = previous.get(cell.id);
      if (!old) continue;
      const afterVolume = cellRemovedVolume(cell);
      const delta = Math.max(0, afterVolume - old.volume);
      if (delta <= 1e-10 && old.stage === cell.stage) continue;
      changed.push({
        id: cell.id, before: old.stage, after: cell.stage,
        damage: cell.damage, newlyRemovedVolume: delta,
      });
      if (emitDebris && delta > 1e-10) {
        // Partial gouges also eject visible fragments instead of turning all mass to dust.
        const chunk = delta * fraction;
        solid += chunk; newDust += delta - chunk;
        materialDebrisCells.push({ cell, volume: delta });
      }
      if (cell.stage === "removed" && old.stage !== "removed")
        newlyRemovedCells.push({ cell, volume: delta });
    }
    state.removedVolume = state.cells.reduce((s, cell) => s + cellRemovedVolume(cell), 0);
    state.survivingVolume = state.originalVolume - state.removedVolume;
    if (changed.length) state.revision++;
    state.clusters = survivingComponents(state);
    this.dustVolume += newDust;
    this.partDust.set(state.part.id, (this.partDust.get(state.part.id) ?? 0) + newDust);
    if (state.removedVolume > beforeVolume + 1e-8) {
      const [px, py, pz] = state.part.position;
      const [sx, sy, sz] = state.part.scale;
      const halfX = Math.max(sx, sz) * 0.52;
      const halfZ = Math.max(sx, sz) * 0.52;
      this.debrisPool.invalidateSupport(
        state.part.id,
        {
          minX: px - halfX,
          maxX: px + halfX,
          minY: py - sy * 0.52,
          maxY: py + sy * 0.52,
          minZ: pz - halfZ,
          maxZ: pz + halfZ,
        },
        state.revision,
      );
    }

    const event = ++this.serial;
    const debris = emitDebris
      ? describeDebris(
          state.part, materialDebrisCells, state.axes, solid,
          this.config.maxDebrisPerImpact, event, direction, motion,
        )
      : [];
    if (emitDebris) {
      this.generatedByPart.set(state.part.id,
        (this.generatedByPart.get(state.part.id) ?? 0) + solid);
      this.generatedDebrisVolume += solid;
      this.debrisPool.add(debris);
    }
    const cellIds = new Set(newlyRemovedCells.map((x) => x.cell.id));
    const removedComponents = components(state, (cell) => cellIds.has(cell.id));
    const removedDelta = new Map(newlyRemovedCells.map(({ cell, volume }) => [cell.id, volume]));
    const beforeIntegrity = 1 - beforeVolume / state.originalVolume;
    const afterIntegrity = state.survivingVolume / state.originalVolume;
    const update = {
      partId: state.part.id, revision: state.revision,
      dirtyCellIds: changed.map((cell) => cell.id),
      survivingCellIds: state.cells.filter((c) => c.stage !== "removed").map((c) => c.id),
      remainingVolume: state.survivingVolume,
    };
    return {
      partId: state.part.id, damagedCells: changed,
      survivingGeometryUpdates: changed.length ? [update] : [],
      survivingClusters: state.clusters.map((cluster) => ({ ...cluster,
        cellIds: [...cluster.cellIds], centroidWorld: [...cluster.centroidWorld] })),
      detachedClusters: removedComponents.map((cells) => ({
        cellIds: cells.map((c) => c.id),
        volume: cells.reduce((n, c) => n + (removedDelta.get(c.id) ?? 0), 0),
        centroidWorld: centroidWorld(state, cells),
      })),
      removedVolume: state.removedVolume - beforeVolume,
      debris, ledger: this.getLedger(),
      structuralIntegrityChanges: {
        before: beforeIntegrity, after: afterIntegrity,
        delta: afterIntegrity - beforeIntegrity,
        disconnectedCellIds: state.clusters.length < 2 ? []
          : state.clusters.slice(1).flatMap((c) => c.cellIds),
      },
    };
  }
  private applyDose(state: PartFractureState, position: Vec3, direction: Vec3,
    radius: number, dose: number, materialFactor: number, motion?: DebrisMotion): FractureResult {
    if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(dose) || dose < 0)
      throw new Error("Impact radius and energy must be finite and non-negative");
    const point = worldToLocal(state.part, position);
    const dir = worldDirToLocal(state.part, direction);
    const dirNorm = Math.hypot(...dir);
    const depth = state.part.scale[state.axes.thickness];
    const depthAxis = state.axes.thickness;
    const faceFactor = dirNorm > 1e-8 ? Math.abs(dir[depthAxis]) / dirNorm : 1;
    const directionalFactor = 0.55 + faceFactor * 0.45;
    const resistance = hardness[state.part.material] *
      Math.sqrt(clamp(depth / 0.28, 0.3, 12));
    const before = new Map<string, { volume: number; stage: FractureCell["stage"] }>();
    const material = state.part.material;
    const isBlast = motion?.mode === "blast";
    const isHammer = motion?.tool === "hammer";
    // Strictly no effect when impact doesn't reach the mesh's oriented bounds.
    const outsideDepth = Math.max(0, Math.abs(point[depthAxis]) - depth / 2);
    for (const cell of state.cells) {
      const distance = Math.hypot(
        cell.center[0] - point[state.axes.u],
        cell.center[1] - point[state.axes.v],
        outsideDepth,
      );
      if (distance > radius) continue;
      const ratio = distance / radius;
      // Smooth artistic blast falloff for dynamite vs tight focused decay for hammer.
      const falloff = isBlast
        ? Math.pow(Math.max(0, 1 - ratio * ratio), 1.3)
        : isHammer
          ? Math.exp(-2.6 * ratio * ratio)
          : Math.exp(-2 * ratio * ratio);
      if (falloff < 0.035) continue;
      const previous = cellRemovedVolume(cell);
      before.set(cell.id, { volume: previous, stage: cell.stage });
      if (cell.stage === "removed") continue;
      const localIncrement = dose * falloff * directionalFactor * materialFactor / resistance;
      if (localIncrement <= 0) continue;
      if (!cell.scar && cell.damage < 1) {
        cell.scar = createScar(cell,
          [point[state.axes.u], point[state.axes.v]],
          [dir[state.axes.u], dir[state.axes.v]],
          material, this.config.seed);
        cell.dentSide = dir[depthAxis] > 0 ? -1 : 1;
      }
      cell.damage = clamp(cell.damage + localIncrement, 0, 1);
      cell.stage = stageOf(cell.damage, material);
    }

    // Connected brittle breach propagation: prevent circular honeycomb webs
    // by snapping heavily fractured brittle cells directly adjacent to a removed
    // cell cleanly out along the irregular jagged lattice seams.
    if (isBrittleMaterial(material) || material === "glass") {
      const bridgeThreshold = material === "glass" ? 0.44 : 0.56;
      const toRemove: number[] = [];
      for (let idx = 0; idx < state.cells.length; idx++) {
        const cell = state.cells[idx];
        if (cell.stage === "removed" || cell.damage < bridgeThreshold || !before.has(cell.id)) continue;
        const touchesRemoved = neighborIndices(idx, state.rows, state.columns)
          .some((n) => state.cells[n].stage === "removed");
        if (touchesRemoved) toRemove.push(idx);
      }
      for (const idx of toRemove) {
        const cell = state.cells[idx];
        cell.damage = 1;
        cell.stage = "removed";
      }
    }

    // Visually register a true direct hit even on a high-strength metal surface.
    if (dose > 0 && before.size) {
      const first = state.cells.filter((c) => before.has(c.id) && c.stage !== "removed")
        .sort((a, b) => {
          const da = Math.hypot(a.center[0] - point[state.axes.u],
            a.center[1] - point[state.axes.v]);
          const db = Math.hypot(b.center[0] - point[state.axes.u],
            b.center[1] - point[state.axes.v]);
          return da - db;
        })[0];
      if (first && first.stage === "intact") {
        first.damage = Math.max(first.damage, 0.15);
        first.stage = stageOf(first.damage, material);
      }
    }
    return this.finalize(state, before, direction, true, motion);
  }
  requestFracture(request: ImpactRequest): FractureResult { return this.applyImpact(request); }
  applyImpact(request: ImpactRequest): FractureResult {
    if (!Number.isFinite(request.energy) || request.energy < 0)
      throw new Error("Energy must be a non-negative finite number");
    const state = this.required(request.partId);
    const strength = toolStrength[request.toolId];
    if (strength === undefined) throw new Error(`Unknown tool ${request.toolId}`);
    const result = this.applyDose(state, request.position, request.direction, request.radius,
      request.energy / 80 * strength,
      toolMaterialFactor(request.toolId, state.part.material),
      this.config.gravityFirst ? {
        mode: request.toolId === "dynamite" ? "blast" : "impact",
        origin: request.position,
        tool: request.toolId,
      } : undefined);
    if (result.damagedCells.length)
      this.emit({ type: "fracture:change", source: "impact", result });
    return result;
  }
  applyStressDamage(request: StressRequest): FractureResult {
    if (!Number.isFinite(request.intensity) || request.intensity < 0)
      throw new Error("Stress intensity must be finite and non-negative");
    const state = this.required(request.partId);
    const result = this.applyDose(state, request.position, request.direction ?? [0, -1, 0],
      request.radius, request.intensity, 1, this.config.gravityFirst ? { mode: "gravity" } : undefined);
    if (result.damagedCells.length)
      this.emit({ type: "fracture:change", source: "stress", result });
    return result;
  }
  detachCluster(
    partId: string,
    clusterId: string,
    options: { emitDebris?: boolean } = {},
  ): FractureResult {
    const state = this.required(partId);
    const cluster = state.clusters.find((c) => c.id === clusterId);
    if (!cluster) throw new Error(`Unknown or already detached cluster: ${clusterId}`);
    const ids = new Set(cluster.cellIds);
    const before = new Map<string, { volume: number; stage: FractureCell["stage"] }>();
    for (const cell of state.cells) {
      if (!ids.has(cell.id)) continue;
      before.set(cell.id, { volume: cellRemovedVolume(cell), stage: cell.stage });
      cell.damage = 1;
      cell.stage = "removed";
    }
    const result = this.finalize(state, before, [0, -1, 0], options.emitDebris ?? true,
      this.config.gravityFirst ? { mode: "gravity" } : undefined);
    if (result.damagedCells.length)
      this.emit({ type: "fracture:change", source: "detach", result });
    return result;
  }
  /**
   * Release only surviving cells of a part which the structural solver has
   * ALREADY declared failed. Supports vertical bias so base-origin ground walls
   * can crumble from their failed lower edge while upper/overturning masonry
   * sheds its weak upper band. No full-box proxy is regenerated.
   */
  crumbleUnsupportedPart(
    partId: string,
    direction: readonly [number, number] | null,
    fraction = 1,
    verticalBias = 0.85,
  ): FractureResult {
    const state = this.required(partId);
    const surviving = state.cells.filter(cell => cell.stage !== "removed");
    const local = worldDirToLocal(state.part, [direction?.[0] ?? 0, verticalBias, direction?.[1] ?? 0]);
    const score = (cell: FractureCell) =>
      cell.center[0] * local[state.axes.u] + cell.center[1] * local[state.axes.v];
    const amount = Number.isFinite(fraction) ? clamp(fraction, 0, 1) : 0;
    const count = Math.ceil(surviving.length * amount);
    if (count < surviving.length) {
      surviving.sort((a, b) => score(b) - score(a) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    }
    const before = new Map<string, { volume: number; stage: FractureCell["stage"] }>();
    for (let i = 0; i < count; i++) {
      const cell = surviving[i];
      before.set(cell.id, { volume: cellRemovedVolume(cell), stage: cell.stage });
      cell.damage = 1;
      cell.stage = "removed";
    }
    const result = this.finalize(state, before, [0, -1, 0], true,
      this.config.gravityFirst ? { mode: "gravity" } : undefined);
    if (result.damagedCells.length) this.emit({ type: "fracture:change", source: "detach", result });
    return result;
  }
  /** Restores original geometry and cumulative bookkeeping; no shape is left behind. */
  reset(partId?: string): void {
    const previous = partId ? [this.required(partId)] : [...this.parts.values()];
    for (const state of previous) {
      const fresh = createPartGrid(state.part, this.config);
      fresh.revision = state.revision + 1;
      fresh.clusters = survivingComponents(fresh);
      this.parts.set(state.part.id, fresh);
      this.pristineRevisions.set(state.part.id, fresh.revision);
      if (partId) this.debrisPool.clear(state.part.id);
    }
    if (partId) {
      this.generatedByPart.delete(partId);
      this.partDust.delete(partId);
    } else {
      this.debrisPool.clear();
      this.generatedByPart.clear();
      this.partDust.clear();
    }
    this.generatedDebrisVolume = [...this.generatedByPart.values()].reduce((s, v) => s + v, 0);
    this.dustVolume = [...this.partDust.values()].reduce((s, v) => s + v, 0);
    this.emit({ type: "fracture:reset", ...(partId ? { partId } : {}) });
  }
}
