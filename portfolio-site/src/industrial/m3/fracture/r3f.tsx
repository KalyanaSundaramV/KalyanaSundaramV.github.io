import { useFrame, useThree } from "@react-three/fiber";
import { sendCameraEffect } from "../camera/events";
import type { ThreeEvent } from "@react-three/fiber";
import { ConvexHullCollider, CuboidCollider, RigidBody, TrimeshCollider, useRapier, type RapierRigidBody, type CollisionEnterPayload } from "@react-three/rapier";
import type { CompoundSecondaryImpactEvent } from "../structure/CompoundClusterBody";
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, useEffect } from "react";
import { isLabTapBlocked } from "@/lib/labTouchGestures";
import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh,
  Euler, Matrix4, Quaternion, Vector3,
  Group, Mesh, MeshStandardMaterial, Object3D,
} from "three";
import { createPartGrid } from "./grid";
import { buildFractureCollider, buildCrackGeometry, buildSurvivingGeometry, buildSurvivingOutlineGeometry } from "./geometry";
import { debrisShapeTriangles } from "./debrisShapes";
import { createDebrisGeometry } from "./debrisGeometry";
import { isSurvivingSurfaceHit, resolveFracturePress, type FracturePointerPress } from "./selection";
import { getFractureMaterials, interiorTexture } from "./materials";
import { hash } from "./math";
import type { DebrisDescriptor, DebrisShape, FractureMaterial, Vec3 } from "./types";
import type { LocalFractureSystem } from "./engine";
import type { DebrisPool } from "./debris";

const SHAPES: DebrisShape[] = ["wedge", "splinter", "shard", "chunk", "slab"];
const SHARD_GEOMETRIES = Object.fromEntries(
  SHAPES.map((shape) => [shape, createDebrisGeometry(shape)]),
) as Record<DebrisShape, BufferGeometry>;
// Same convex vertices as the existing mesh-derived automatic collider.
const HULL_POINTS = Object.fromEntries(SHAPES.map(shape => {
  const unique = new Map<string, Vec3>();
  for (const triangle of debrisShapeTriangles(shape))
    for (const vertex of triangle) unique.set(vertex.join(","), vertex);
  return [shape, Array.from(unique.values())];
})) as Record<DebrisShape, Vec3[]>;
const scaledHulls = new WeakMap<Vec3, Map<DebrisShape, Float32Array>>();
function scaledHull(descriptor: DebrisDescriptor): Float32Array {
  let shapes = scaledHulls.get(descriptor.size);
  if (!shapes) { shapes = new Map(); scaledHulls.set(descriptor.size, shapes); }
  const cached = shapes.get(descriptor.shape);
  if (cached) return cached;
  const points = HULL_POINTS[descriptor.shape];
  const result = new Float32Array(points.length * 3);
  for (let index = 0; index < points.length; index++)
    for (let axis = 0; axis < 3; axis++)
      result[index * 3 + axis] = points[index][axis] * descriptor.size[axis];
  shapes.set(descriptor.shape, result);
  return result;
}
const debrisMaterials = new Map<FractureMaterial, MeshStandardMaterial>();
function debrisMaterial(material: FractureMaterial) {
  let cached = debrisMaterials.get(material);
  if (!cached) {
    cached = new MeshStandardMaterial({
      map: interiorTexture(material),
      color: "#ede8de",
      vertexColors: true,
      metalness: material === "steel" ? 0.72 : 0,
      roughness: material === "steel" ? 0.5 : 0.94,
    });
    debrisMaterials.set(material, cached);
  }
  return cached;
}

const _sleepQuat = new Quaternion();
const _sleepEuler = new Euler();
const _instanceTint = new Color();

function setInstanceMineralColor(mesh: InstancedMesh, index: number, id: string): void {
  const h = hash(`${id}:tint`);
  const warm = (hash(`${id}:warm`) - 0.5) * 0.08;
  const l = 0.86 + h * 0.24;
  _instanceTint.setRGB(
    Math.min(1.08, l + warm * 0.6),
    Math.min(1.06, l),
    Math.min(1.04, l - warm),
  );
  mesh.setColorAt(index, _instanceTint);
}

/** New hover path: edges are generated from *surviving* geometry, including new apertures. */
export function FractureSelectionOutline({ system, partId, revision }: {
  system: LocalFractureSystem; partId: string; revision: number;
}) {
  const state = useMemo(() => system.getState(partId), [system, partId, revision]);
  const edges = useMemo(() => buildSurvivingOutlineGeometry(state), [state]);
  const part = state.part;
  useEffect(() => () => edges.dispose(), [edges]);
  return (
    <lineSegments geometry={edges} position={part.position}
      rotation={part.rotation} raycast={() => {}} renderOrder={80}>
      <lineBasicMaterial color="#ffe09c" transparent opacity={0.92}
        depthTest={false} depthWrite={false} toneMapped={false} />
    </lineSegments>
  );
}

export type PointerResolver = {
  onUp: (event: PointerEvent) => void;
  onCancel: (event: PointerEvent) => void;
};
const activePointerResolvers = new Set<PointerResolver>();
let windowPointerBound = false;
const handleGlobalPointerUp = (event: PointerEvent) => {
  for (const r of activePointerResolvers) r.onUp(event);
};
const handleGlobalPointerCancel = (event: PointerEvent) => {
  for (const r of activePointerResolvers) r.onCancel(event);
};
export function registerPointerResolver(resolver: PointerResolver) {
  activePointerResolvers.add(resolver);
  if (!windowPointerBound && typeof window !== "undefined") {
    windowPointerBound = true;
    window.addEventListener("pointerup", handleGlobalPointerUp);
    window.addEventListener("pointercancel", handleGlobalPointerCancel);
  }
  return () => {
    activePointerResolvers.delete(resolver);
    if (windowPointerBound && activePointerResolvers.size === 0 && typeof window !== "undefined") {
      windowPointerBound = false;
      window.removeEventListener("pointerup", handleGlobalPointerUp);
      window.removeEventListener("pointercancel", handleGlobalPointerCancel);
    }
  };
}

interface BatchPartEntry {
  readonly partId: string;
  readonly kind: string;
  readonly vertexStart: number;
  readonly vertexCount: number;
}
interface BatchPartRange {
  readonly endTri: number;
  readonly partId: string;
  readonly kind: string;
}
interface StaticFractureBatchData {
  readonly key: string;
  readonly material: MeshStandardMaterial;
  readonly geometry: BufferGeometry;
  readonly indexArray: Uint32Array;
  readonly indexAttr: BufferAttribute;
  readonly entries: readonly BatchPartEntry[];
}

function findPartByFace(
  ranges: readonly BatchPartRange[],
  faceIndex: number | null | undefined,
): BatchPartRange | null {
  if (faceIndex == null || faceIndex < 0 || ranges.length === 0) return null;
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (faceIndex < ranges[mid].endTri) {
      if (mid === 0 || faceIndex >= ranges[mid - 1].endTri) return ranges[mid];
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return null;
}

const StaticFractureBatchMesh = memo(function StaticFractureBatchMesh({
  batch,
  system,
  excludedIds,
  onTarget,
  onHover,
}: {
  batch: StaticFractureBatchData;
  system: LocalFractureSystem;
  excludedIds: ReadonlySet<string>;
  onTarget?: (hit: { point: Vec3; partId: string; label: string }) => void;
  onHover?: (id: string | null) => void;
}) {
  const meshRef = useRef<Mesh>(null);
  const rangesRef = useRef<BatchPartRange[]>([]);
  const lastHoveredRef = useRef<string | null>(null);
  const prevBatchRef = useRef<StaticFractureBatchData | null>(null);
  const prevExcludedMaskRef = useRef<Uint8Array | null>(null);
  const pressedRef = useRef<{
    pointerId: number;
    pointerType: string;
    clientX: number;
    clientY: number;
    partId: string;
    kind: string;
    point: Vec3;
    revision: number;
  } | null>(null);
  const latestRef = useRef({ system, onTarget, onHover, excludedIds });
  latestRef.current = { system, onTarget, onHover, excludedIds };

  useLayoutEffect(() => {
    const { indexArray, indexAttr, entries, geometry } = batch;
    // Skip index rebuild & GPU upload if none of THIS batch's own parts changed exclusion state.
    const batchChanged = prevBatchRef.current !== batch;
    let mask = prevExcludedMaskRef.current;
    let dirty = batchChanged || !mask || mask.length !== entries.length;
    if (dirty) {
      mask = new Uint8Array(entries.length);
      for (let i = 0; i < entries.length; i++) {
        mask[i] = excludedIds.has(entries[i].partId) ? 1 : 0;
      }
      prevBatchRef.current = batch;
      prevExcludedMaskRef.current = mask;
    } else {
      for (let i = 0; i < entries.length; i++) {
        const nextBit = excludedIds.has(entries[i].partId) ? 1 : 0;
        if (mask![i] !== nextBit) {
          mask![i] = nextBit;
          dirty = true;
        }
      }
    }
    if (!dirty) return;

    const ranges: BatchPartRange[] = [];
    let write = 0;
    for (let i = 0; i < entries.length; i++) {
      if (mask![i]) continue;
      const entry = entries[i];
      const start = entry.vertexStart;
      const count = entry.vertexCount;
      for (let v = 0; v < count; v++) {
        indexArray[write++] = start + v;
      }
      ranges.push({
        endTri: write / 3,
        partId: entry.partId,
        kind: entry.kind,
      });
    }
    rangesRef.current = ranges;
    if (pressedRef.current && excludedIds.has(pressedRef.current.partId)) pressedRef.current = null;
    if (lastHoveredRef.current && excludedIds.has(lastHoveredRef.current)) {
      lastHoveredRef.current = null;
      document.body.style.cursor = "";
    }
    indexAttr.needsUpdate = true;
    geometry.setDrawRange(0, write);
    if (meshRef.current) {
      meshRef.current.visible = write > 0;
    }
  }, [batch, excludedIds]);

  const resolvePress = (up: { pointerId: number; clientX: number; clientY: number }) => {
    const active = pressedRef.current;
    if (!active || active.pointerId !== up.pointerId) return false;
    pressedRef.current = null;
    if (isLabTapBlocked(up.pointerId)) return false;
    const dragLimit = active.pointerType === "touch" ? 18 : 12;
    if (Math.hypot(up.clientX - active.clientX, up.clientY - active.clientY) > dragLimit) {
      return false;
    }
    const { system: sys, onTarget: emitTarget, excludedIds: excluded } = latestRef.current;
    if (excluded.has(active.partId) || !sys.hasPart(active.partId) ||
        sys.getPartRevision(active.partId) !== active.revision ||
        sys.getPartSurvivingVolume(active.partId) <= 1e-8) {
      return false;
    }
    emitTarget?.({
      point: active.point,
      partId: active.partId,
      label: `${active.kind} - localized`,
    });
    return true;
  };

  useEffect(() => {
    const resolver: PointerResolver = {
      onUp: (event) => {
        if (pressedRef.current) resolvePress(event);
      },
      onCancel: (event) => {
        if (pressedRef.current?.pointerId === event.pointerId) {
          pressedRef.current = null;
        }
      },
    };
    return registerPointerResolver(resolver);
  }, []);

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    const primaryInput =
      event.button === 0 || event.pointerType === "touch" || event.pointerType === "pen";
    if (!primaryInput || isLabTapBlocked(event.pointerId)) {
      pressedRef.current = null;
      return;
    }
    const hit = findPartByFace(rangesRef.current, event.faceIndex);
    if (!hit) return;
    if (excludedIds.has(hit.partId) || !system.hasPart(hit.partId) || system.getPartSurvivingVolume(hit.partId) <= 1e-8) {
      return;
    }
    event.stopPropagation();
    pressedRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      clientX: event.clientX,
      clientY: event.clientY,
      partId: hit.partId,
      kind: hit.kind,
      revision: system.getPartRevision(hit.partId),
      point: [event.point.x, event.point.y, event.point.z],
    };
  };

  const handlePointerUp = (event: ThreeEvent<PointerEvent>) => {
    if (resolvePress(event)) {
      event.stopPropagation();
    }
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    const hit = findPartByFace(rangesRef.current, event.faceIndex);
    if (!hit || excludedIds.has(hit.partId)) return;
    event.stopPropagation();
    if (lastHoveredRef.current !== hit.partId) {
      lastHoveredRef.current = hit.partId;
      latestRef.current.onHover?.(hit.partId);
    }
    document.body.style.cursor = "crosshair";
  };

  const handlePointerOut = () => {
    if (lastHoveredRef.current !== null) {
      lastHoveredRef.current = null;
      latestRef.current.onHover?.(null);
    }
    document.body.style.cursor = "";
  };

  return (
    <mesh
      ref={meshRef}
      geometry={batch.geometry}
      material={batch.material}
      castShadow
      receiveShadow
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => { pressedRef.current = null; }}
      onPointerMove={handlePointerMove}
      onPointerOut={handlePointerOut}
    />
  );
});

/**
 * Render-only static batching for intact fracture parts, grouped by exact
 * exterior material. Preserves 100% identical geometry, per-cell vertex colors,
 * textures, normals, shadows, painterly conversion, and per-part picking.
 */
export const StaticIntactFractureBatches = memo(function StaticIntactFractureBatches({
  system,
  partIds,
  excludedIds,
  onTarget,
  onHover,
}: {
  system: LocalFractureSystem;
  partIds: readonly string[];
  excludedIds: ReadonlySet<string>;
  onTarget?: (hit: { point: Vec3; partId: string; label: string }) => void;
  onHover?: (id: string | null) => void;
}) {
  const batches = useMemo<StaticFractureBatchData[]>(() => {
    const groups = new Map<string, {
      material: MeshStandardMaterial;
      parts: Array<{ partId: string; kind: string; geom: BufferGeometry }>;
      totalVerts: number;
    }>();
    const mat4 = new Matrix4();
    const posVec = new Vector3();
    const rotEuler = new Euler();
    const quat = new Quaternion();
    const unitScale = new Vector3(1, 1, 1);

    for (const partId of partIds) {
      if (!system.hasPart(partId)) continue;
      const current = system.getState(partId);
      const state = system.isPartPristine(partId) ? current : createPartGrid(current.part, system.config);
      const geom = buildSurvivingGeometry(state);
      const posAttr = geom.getAttribute("position");
      if (!posAttr || posAttr.count === 0) {
        geom.dispose();
        continue;
      }
      posVec.set(state.part.position[0], state.part.position[1], state.part.position[2]);
      rotEuler.set(state.part.rotation[0], state.part.rotation[1], state.part.rotation[2]);
      quat.setFromEuler(rotEuler);
      mat4.compose(posVec, quat, unitScale);
      geom.applyMatrix4(mat4);

      const key = `${state.part.material}:${state.part.color}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          material: getFractureMaterials(state.part)[0],
          parts: [],
          totalVerts: 0,
        };
        groups.set(key, group);
      }
      group.parts.push({ partId, kind: state.part.kind, geom });
      group.totalVerts += posAttr.count;
    }

    const built: StaticFractureBatchData[] = [];
    for (const [key, group] of groups) {
      const total = group.totalVerts;
      const positions = new Float32Array(total * 3);
      const normals = new Float32Array(total * 3);
      const uvs = new Float32Array(total * 2);
      const colors = new Float32Array(total * 3);
      const entries: BatchPartEntry[] = [];
      let cursor = 0;

      for (const item of group.parts) {
        const g = item.geom;
        const pArr = g.attributes.position.array as Float32Array;
        const nArr = g.attributes.normal.array as Float32Array;
        const uArr = g.attributes.uv.array as Float32Array;
        const cArr = g.attributes.color.array as Float32Array;
        const count = g.attributes.position.count;
        positions.set(pArr, cursor * 3);
        normals.set(nArr, cursor * 3);
        uvs.set(uArr, cursor * 2);
        colors.set(cArr, cursor * 3);
        entries.push({
          partId: item.partId,
          kind: item.kind,
          vertexStart: cursor,
          vertexCount: count,
        });
        cursor += count;
        g.dispose();
      }

      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
      geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
      geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));

      const indexArray = new Uint32Array(total);
      for (let i = 0; i < total; i++) indexArray[i] = i;
      const indexAttr = new BufferAttribute(indexArray, 1).setUsage(DynamicDrawUsage);
      geometry.setIndex(indexAttr);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();

      built.push({
        key,
        material: group.material,
        geometry,
        indexArray,
        indexAttr,
        entries,
      });
    }
    return built;
  }, [system, partIds]);

  useEffect(() => () => {
    for (const batch of batches) {
      batch.geometry.dispose();
    }
  }, [batches]);

  return (
    <>
      {batches.map((batch) => (
        <StaticFractureBatchMesh
          key={batch.key}
          batch={batch}
          system={system}
          excludedIds={excludedIds}
          onTarget={onTarget}
          onHover={onHover}
        />
      ))}
    </>
  );
});

/** One fixed Rapier body per surviving part; not one body per cell. */
export const FracturePartMesh = memo(function FracturePartMesh({
  system, partId, revision,
  onTarget, onHover, selectable = true, renderMesh = true,
}: {
  system: LocalFractureSystem;
  partId: string;
  revision: number;
  onTarget?: (hit: { point: Vec3; partId: string; label: string }) => void;
  onHover?: (id: string | null) => void;
  selectable?: boolean;
  renderMesh?: boolean;
}) {
  const batchedIntact = !renderMesh && system.isPartPristine(partId);
  const state = useMemo(() => system.getState(partId), [system, partId, revision]);
  const geometry = useMemo(
    () => (batchedIntact ? null : buildSurvivingGeometry(state)),
    [batchedIntact, state],
  );
  const cracks = useMemo(
    () => (batchedIntact ? null : buildCrackGeometry(state)),
    [batchedIntact, state],
  );
  const hasCracks = !batchedIntact && (cracks?.attributes.position?.count ?? 0) > 0;
  const materials = useMemo(
    () => (batchedIntact ? null : getFractureMaterials(state.part)),
    [batchedIntact, state.part],
  );
  const collision = useMemo(() => {
    if (batchedIntact) {
      if (state.survivingVolume <= 1e-8) return null;
      return {
        kind: "cuboid" as const,
        center: [0, 0, 0] as Vec3,
        halfExtents: [
          state.part.scale[0] * 0.5,
          state.part.scale[1] * 0.5,
          state.part.scale[2] * 0.5,
        ] as Vec3,
      };
    }
    return buildFractureCollider(state, geometry!, system.debrisPool.limits.collidersPerPart);
  }, [batchedIntact, state, geometry, system]);
  const mesh = useRef<Mesh>(null);
  const pressed = useRef<{ press: FracturePointerPress; geometry: BufferGeometry } | null>(null);
  const latestRef = useRef({ selectable, system, partId, onTarget, kind: state.part.kind });
  latestRef.current = { selectable, system, partId, onTarget, kind: state.part.kind };

  const resolvePress = (up: { pointerId: number; clientX: number; clientY: number }) => {
    const active = pressed.current;
    if (!active || active.press.pointerId !== up.pointerId) return false;
    pressed.current = null;
    if (isLabTapBlocked(up.pointerId)) return false;
    const { selectable: canSelect, system: sys, partId: id, onTarget: emitTarget, kind } = latestRef.current;
    if (!canSelect || !mesh.current || !sys.hasPart(id)) return false;
    const point = resolveFracturePress(
      active.press,
      up,
      sys.getPartRevision(id),
      sys.getPartSurvivingVolume(id),
      active.geometry,
      mesh.current.matrixWorld,
      { allowRevisionAdvance: true },
    );
    if (!point) return false;
    emitTarget?.({ point, partId: id, label: `${kind} - localized` });
    return true;
  };

  useEffect(() => () => { geometry?.dispose(); cracks?.dispose(); }, [geometry, cracks]);
  useEffect(() => {
    if (!selectable) pressed.current = null;
  }, [selectable]);
  useEffect(() => {
    if (batchedIntact) return;
    const resolver: PointerResolver = {
      onUp: (event) => {
        if (pressed.current) resolvePress(event);
      },
      onCancel: (event) => {
        if (pressed.current?.press.pointerId === event.pointerId) {
          pressed.current = null;
        }
      },
    };
    return registerPointerResolver(resolver);
  }, [batchedIntact]);

  const beginSelection = (event: ThreeEvent<PointerEvent>) => {
    const primaryInput =
      event.button === 0 || event.pointerType === "touch" || event.pointerType === "pen";
    if (!selectable || !primaryInput || isLabTapBlocked(event.pointerId) || !mesh.current || !geometry || !system.hasPart(partId)) {
      pressed.current = null;
      return;
    }
    const currentRevision = system.getPartRevision(partId);
    if (system.getPartSurvivingVolume(partId) <= 1e-8) {
      pressed.current = null;
      return;
    }
    const point: Vec3 = [event.point.x, event.point.y, event.point.z];
    if (
      currentRevision === revision &&
      !isSurvivingSurfaceHit(geometry, mesh.current.matrixWorld, event.faceIndex ?? undefined, point)
    ) {
      return;
    }
    event.stopPropagation();
    pressed.current = {
      press: {
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        revision: currentRevision,
        faceIndex: event.faceIndex ?? 0,
        point,
        pointerType: event.pointerType,
      },
      geometry,
    };
  };
  const finishSelection = (event: ThreeEvent<PointerEvent>) => {
    if (resolvePress(event)) {
      event.stopPropagation();
    }
  };
  const { world } = useRapier();
  const wakeDynamicAbove = useCallback(() => {
    const [px, py, pz] = state.part.position;
    const [sx, sy, sz] = state.part.scale;
    const halfXZ = Math.max(sx, sz) * 0.56 + 0.45;
    const minY = py - sy * 0.52 - 0.25;
    try {
      world.forEachRigidBody((rb) => {
        if (!rb.isDynamic() || !rb.isSleeping()) return;
        const t = rb.translation();
        if (
          t.y >= minY &&
          Math.abs(t.x - px) <= halfXZ &&
          Math.abs(t.z - pz) <= halfXZ
        ) {
          rb.wakeUp();
        }
      });
    } catch {
      // Ignore transient Rapier world teardown during reset.
    }
  }, [world, state.part.position, state.part.scale]);
  useEffect(() => {
    if (revision > 0) wakeDynamicAbove();
  }, [revision, wakeDynamicAbove]);
  useEffect(() => () => { wakeDynamicAbove(); }, [wakeDynamicAbove]);
  if (state.survivingVolume <= 1e-8) return null;
  return (
    <RigidBody type="fixed" colliders={false}
      position={state.part.position} rotation={state.part.rotation}
      userData={{ buildingPartId: partId }}>
      {collision?.kind === "cuboid" && (
        <CuboidCollider key="solid" args={collision.halfExtents}
          position={collision.center} />
      )}
      {collision?.kind === "trimesh" && (
        <TrimeshCollider key={`cut:${revision}`}
          args={[collision.vertices, collision.indices]} />
      )}
      {!batchedIntact && geometry && materials && (
        <mesh ref={mesh} geometry={geometry} material={materials}
          castShadow={!(state.part.id.startsWith("metro-") && state.part.material === "glass")} receiveShadow
          onPointerDown={beginSelection}
          onPointerUp={finishSelection}
          onPointerCancel={() => { pressed.current = null; }}
          onPointerOver={(event) => {
            if (!selectable) return;
            event.stopPropagation();
            onHover?.(partId);
            document.body.style.cursor = "crosshair";
          }}
          onPointerOut={() => {
            onHover?.(null);
            document.body.style.cursor = "";
          }}
        />
      )}
      {hasCracks && cracks && (
        <lineSegments geometry={cracks} raycast={() => {}}>
          <lineBasicMaterial color="#2b231e" transparent opacity={0.86}
            depthWrite={false} />
        </lineSegments>
      )}
    </RigidBody>
  );
});

type HazardMap = { current: Map<string, { id: string; x: number; z: number; radius: number }> };
const SHARD_SIM_DENSITY: Record<FractureMaterial, number> = {
  concrete: 32, "reinforced-concrete": 32, steel: 21, brick: 28, wood: 13,
  glass: 12, plaster: 16, stone: 35, tile: 19,
};
type ActivePoseRegistry = Map<string, Object3D>;

const ActiveShard = memo(function ActiveShard({ descriptor, pool, hazards, onSecondaryImpact, poses }: {
  descriptor: DebrisDescriptor; pool: DebrisPool;
  poses?: ActivePoseRegistry;
  hazards?: HazardMap;
  onSecondaryImpact?: (event: CompoundSecondaryImpactEvent) => boolean;
}) {
  const body = useRef<RapierRigidBody>(null);
  const poseObject = useRef<Group>(null);
  const hull = useMemo(() => poses ? scaledHull(descriptor) : null, [poses, descriptor]);
  const hullArgs = useMemo(() => hull ? [hull] as [Float32Array] : null, [hull]);
  useLayoutEffect(() => {
    if (!poses || !poseObject.current) return;
    const object = poseObject.current;
    poses.set(descriptor.id, object);
    return () => { if (poses.get(descriptor.id) === object) poses.delete(descriptor.id); };
  }, [poses, descriptor.id]);
  const { gl } = useThree();
  useEffect(() => {
    if (descriptor.volume > (pool.gravityFirst ? 0.35 : 0.1)) {
      sendCameraEffect(gl.domElement, {
        type: "major-fragment-fall",
        point: descriptor.position,
        durationMs: 2400,
        samplePosition: () => {
          const p = body.current?.translation();
          return p ? [p.x, p.y, p.z] : null;
        },
      });
    }
  }, [descriptor, gl, pool]);
  const poseTick = useRef(0);
  const preImpactVelocity = useRef<Vec3>([0, 0, 0]);
  const lastSupportPartId = useRef<string | null>(null);
  const canDamage = pool.gravityFirst && descriptor.volume >= 0.35 && Boolean(onSecondaryImpact);
  const groundDustSent = useRef(false);
  useFrame(() => {
    const current = body.current;
    if (!current) return;
    if (pool.gravityFirst && ++poseTick.current % 4 !== 0) return;
    const p = current.translation();
    if (hazards) hazards.current.set(descriptor.id, { id: descriptor.id, x: p.x, z: p.z, radius: Math.max(...descriptor.size) * 0.5 });
    if (pool.gravityFirst) {
      const velocity = current.linvel();
      pool.rememberPose(descriptor.id, p, velocity);
      preImpactVelocity.current[0] = velocity.x;
      preImpactVelocity.current[1] = velocity.y;
      preImpactVelocity.current[2] = velocity.z;
    }
  });
  useEffect(() => () => { hazards?.current.delete(descriptor.id); }, [hazards, descriptor.id]);
  const launched = useRef(false);
  useEffect(() => {
    const current = body.current;
    if (!current || launched.current) return;
    launched.current = true;
    if (descriptor.launchVelocity) {
      const [x, y, z] = descriptor.launchVelocity;
      current.setLinvel({ x, y, z }, true);
    } else current.applyImpulse({
      x: descriptor.impulse[0], y: descriptor.impulse[1], z: descriptor.impulse[2],
    }, true);
  }, [descriptor]);
  const handleCollision = (payload: CollisionEnterPayload) => {
    const current = body.current;
    if (!current) return;
    const targetPartId = (payload.other.rigidBodyObject?.userData as
      { buildingPartId?: string } | undefined)?.buildingPartId;
    const at = current.translation();
    const manifold = (payload as CollisionEnterPayload & { manifold?: {
      numSolverContacts?: () => number;
      solverContactPoint?: (index: number) => { x: number; y: number; z: number } | null;
    } }).manifold;
    const contact = (manifold?.numSolverContacts?.() ?? 0) > 0
      ? manifold?.solverContactPoint?.(0) : null;
    const contactY = contact?.y ?? at.y;
    if (targetPartId && contactY <= at.y + 0.18) {
      lastSupportPartId.current = targetPartId;
    } else if (!targetPartId && contactY <= 0.5) {
      lastSupportPartId.current = "__ground__";
    }
    const dropHeight = Math.max(0, (descriptor.releaseOriginY ?? descriptor.position[1]) - at.y);
    if (dropHeight < 0.55) return;
    const live = current.linvel();
    const previous = preImpactVelocity.current;
    const liveSpeed = Math.hypot(live.x, live.y, live.z);
    const previousSpeed = Math.hypot(...previous);
    const speed = Math.max(liveSpeed, previousSpeed);
    if (speed < 1.9) return;
    const v = previousSpeed > liveSpeed ? previous : [live.x, live.y, live.z];
    if (!groundDustSent.current && !targetPartId && descriptor.material !== "steel" &&
       descriptor.material !== "glass" &&
       contactY < 0.55 && speed >= 2.3) {
      groundDustSent.current = true;
      gl.domElement.dispatchEvent(new CustomEvent("m3-ground-dust", { detail: {
        position: contact ? [contact.x, contact.y, contact.z] : [at.x, 0.12, at.z],
        material: descriptor.material,
        volume: descriptor.volume,
        strength: Math.min(0.85, Math.sqrt(descriptor.volume) * speed * 0.14),
      } }));
    }
    if (!canDamage || !targetPartId || targetPartId === descriptor.partId || !onSecondaryImpact) return;
    onSecondaryImpact({
      clusterId: descriptor.id,
      targetPartId,
      contactPoint: contact ? [contact.x, contact.y, contact.z] : [at.x, at.y, at.z],
      impactDirection: [v[0] / speed, v[1] / speed, v[2] / speed],
      impactSpeed: speed,
      bodyMass: descriptor.volume * SHARD_SIM_DENSITY[descriptor.material],
      dropHeight,
    });
  };
  return (
    <RigidBody key={descriptor.id} ref={body}
      type="dynamic" colliders={poses ? false : "hull"} canSleep
      onCollisionEnter={handleCollision}
      position={descriptor.position} rotation={descriptor.rotation}
      linearDamping={0.25} angularDamping={0.45}
      onSleep={() => {
        const current = body.current;
        if (!current) return;
        const point = current.translation();
        const support = {
          partId: lastSupportPartId.current ?? (point.y <= 0.48 ? "__ground__" : "__elevated__"),
          y: point.y,
        };
        if (pool.gravityFirst) {
          const rotation = current.rotation();
          _sleepQuat.set(rotation.x, rotation.y, rotation.z, rotation.w);
          _sleepEuler.setFromQuaternion(_sleepQuat);
          pool.settle(descriptor.id, [point.x, point.y, point.z], [_sleepEuler.x, _sleepEuler.y, _sleepEuler.z], support);
        } else pool.settle(descriptor.id, [point.x, point.y, point.z], undefined, support);
      }}
    >
      {poses && hullArgs ? (
        <>
          <ConvexHullCollider args={hullArgs} restitution={0.02} />
          <group ref={poseObject} />
        </>
      ) : (
        <mesh geometry={SHARD_GEOMETRIES[descriptor.shape]}
          material={debrisMaterial(descriptor.material)} scale={descriptor.size}
          castShadow receiveShadow raycast={() => {}} />
      )}
    </RigidBody>
  );
});

/** Active visuals share a draw call by shape/material; each Rapier body
 * retains its own exact convex hull and collision callbacks. */
const ActiveShardBatch = memo(function ActiveShardBatch({ items, poses, playbackRate = 1 }: {
  items: DebrisDescriptor[]; poses: ActivePoseRegistry; playbackRate?: number;
}) {
  const mesh = useRef<InstancedMesh>(null);
  const inverse = useMemo(() => new Matrix4(), []);
  const transform = useMemo(() => new Matrix4(), []);
  const scale = useMemo(() => new Matrix4(), []);
  const capacityRef = useRef(0);
  if (items.length > capacityRef.current)
    capacityRef.current = 2 ** Math.ceil(Math.log2(Math.max(8, items.length)));
  const capacity = capacityRef.current;

  const update = () => {
    const target = mesh.current;
    if (!target || items.length === 0) return;
    target.updateWorldMatrix(true, false);
    inverse.copy(target.matrixWorld).invert();
    let count = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const object = poses.get(item.id);
      if (!object) continue;
      object.updateWorldMatrix(true, false);
      scale.makeScale(item.size[0], item.size[1], item.size[2]);
      transform.multiplyMatrices(inverse, object.matrixWorld).multiply(scale);
      target.setMatrixAt(count++, transform);
    }
    target.count = count;
    target.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    target.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < items.length; i++) {
      setInstanceMineralColor(target, i, items[i].id);
    }
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    update();
  }, [items, poses, capacity]);
  useFrame(() => {
    if (playbackRate > 0) update();
  });
  return (
    <instancedMesh ref={mesh}
      args={[SHARD_GEOMETRIES[items[0].shape], debrisMaterial(items[0].material), capacity]}
      castShadow receiveShadow frustumCulled={false} raycast={() => {}} />
  );
});

/** Overflow & archived rubble uses the same angular meshes/materials and no extra Rapier body. */
function PassiveBatch({ items, pool }: { items: DebrisDescriptor[]; pool: DebrisPool }) {
  const mesh = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const flying = useRef<number[]>([]);
  const previousItems = useRef<DebrisDescriptor[]>([]);
  const previousTarget = useRef<InstancedMesh | null>(null);
  const shape = items[0].shape, material = items[0].material;
  const capacityRef = useRef(0);
  if (items.length > capacityRef.current) {
    const ceiling = Math.max(items.length, pool.limits.visibleInstances);
    capacityRef.current = Math.min(ceiling, 2 ** Math.ceil(Math.log2(Math.max(16, items.length))));
  }
  const capacity = capacityRef.current;
  const write = (index: number, time: number): boolean => {
    const target = mesh.current;
    if (!target) return false;
    const item = items[index];
    const flight = item.visualFlight;
    let stillFlying = false;
    dummy.position.set(item.position[0], item.position[1], item.position[2]);
    if (flight) {
      const elapsed = Math.max(0, time - flight.startTime);
      const floor = Math.max(item.size[1] * 0.35, 0.035);
      const startY = Math.max(floor, item.position[1]);
      const fallTime = (flight.velocity[1] +
        Math.sqrt(flight.velocity[1] ** 2 + 2 * 12 * (startY - floor))) / 12;
      const t = Math.min(elapsed, Math.max(0, fallTime));
      dummy.position.set(
        item.position[0] + flight.velocity[0] * t,
        Math.max(floor, startY + flight.velocity[1] * t - 6 * t * t),
        item.position[2] + flight.velocity[2] * t,
      );
      stillFlying = elapsed < fallTime;
    }
    dummy.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
    dummy.scale.set(item.size[0], item.size[1], item.size[2]);
    dummy.updateMatrix();
    target.setMatrixAt(index, dummy.matrix);
    return stillFlying;
  };
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const replaced = previousTarget.current !== target;
    const priorFlying = new Set(flying.current);
    const old = previousItems.current;
    flying.current.length = 0;
    target.count = items.length;
    if (replaced) target.instanceMatrix.setUsage(DynamicDrawUsage);
    let dirty = false;
    let colorDirty = false;
    for (let index = 0; index < items.length; index++) {
      const item = items[index], before = old[index];
      const same = !replaced && before && before.id === item.id &&
        before.position === item.position && before.rotation === item.rotation &&
        before.size === item.size && before.visualFlight === item.visualFlight;
      if (same) {
        if (priorFlying.has(index)) flying.current.push(index);
        continue;
      }
      if (write(index, pool.visualTime)) flying.current.push(index);
      if (replaced || !before || before.id !== item.id) {
        setInstanceMineralColor(target, index, item.id);
        colorDirty = true;
      }
      dirty = true;
    }
    previousItems.current = items;
    previousTarget.current = target;
    if (dirty) target.instanceMatrix.needsUpdate = true;
    if (colorDirty && target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [items, pool, dummy, capacity]);
  useFrame(() => {
    if (!mesh.current || flying.current.length === 0) return;
    let remaining = 0;
    for (let i = 0; i < flying.current.length; i++) {
      const index = flying.current[i];
      if (write(index, pool.visualTime)) flying.current[remaining++] = index;
    }
    flying.current.length = remaining;
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh}
      args={[SHARD_GEOMETRIES[shape], debrisMaterial(material), capacity]}
      castShadow={items[0].pendingPhysical === true} receiveShadow frustumCulled={false} raycast={() => {}} />
  );
}

/**
 * Place within the parent <Physics>, not a second physics world.
 * Passive rubble is instanced and budgeted; dynamic pieces have a hard cap.
 */
export const FractureDebrisLayer = memo(function FractureDebrisLayer({ pool, hazards, playbackRate = 1, onSecondaryImpact }: {
  pool: DebrisPool; hazards?: HazardMap; playbackRate?: number;
  onSecondaryImpact?: (event: CompoundSecondaryImpactEvent) => boolean;
}) {
  const [revision, setRevision] = useState(pool.getRevision());
  const { world, rapier } = useRapier();
  const poses = useMemo<ActivePoseRegistry>(() => new Map(), [pool]);
  const queryRotation = useMemo(() => new Quaternion(), []);
  const queryEuler = useMemo(() => new Euler(), []);
  const publishedRevision = useRef(revision);
  const queryFailed = useRef(false);
  const queryShapes = useMemo(() => new WeakMap<Float32Array, InstanceType<typeof rapier.ConvexPolyhedron>>(), [rapier, pool]);
  const canAdmit = (descriptor: DebrisDescriptor): boolean => {
    try {
      queryRotation.setFromEuler(queryEuler.set(...descriptor.rotation));
      const vertices = scaledHull(descriptor);
      let shape = queryShapes.get(vertices);
      if (!shape) { shape = new rapier.ConvexPolyhedron(vertices); queryShapes.set(vertices, shape); }
      const hit = world.intersectionWithShape(
        { x: descriptor.position[0], y: descriptor.position[1], z: descriptor.position[2] },
        queryRotation, shape, rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      );
      return hit == null;
    } catch (error) {
      if (!queryFailed.current) {
        queryFailed.current = true;
        console.warn("Industrial debris admission query failed; refusing overlapping physical spawns.", error);
      }
      return false;
    }
  };
  useFrame((_, delta) => {
    pool.tick(pool.gravityFirst ? delta * Math.max(0, playbackRate) : delta,
      pool.gravityFirst ? canAdmit : undefined);
    const next = pool.getRevision();
    if (next !== publishedRevision.current) {
      publishedRevision.current = next;
      setRevision(next);
    }
  });
  const debris = useMemo(() => pool.snapshot(), [pool, revision]);
  const batches = useMemo(() => {
    const groups = new Map<string, DebrisDescriptor[]>();
    for (const piece of debris.passive) {
      const key = `${piece.material}:${piece.shape}:${piece.pendingPhysical ? "pending" : "settled"}`;
      const group = groups.get(key) ?? [];
      group.push(piece);
      groups.set(key, group);
    }
    return [...groups.entries()];
  }, [debris]);
  const activeBatches = useMemo(() => {
    const groups = new Map<string, DebrisDescriptor[]>();
    if (pool.gravityFirst) for (const piece of debris.active) {
      const key = `${piece.material}:${piece.shape}`;
      const group = groups.get(key) ?? [];
      group.push(piece);
      groups.set(key, group);
    }
    return [...groups.entries()];
  }, [debris, pool]);
  return (
    <>
      {debris.active.map((piece) =>
        <ActiveShard key={piece.id} descriptor={piece} pool={pool} hazards={hazards}
          poses={pool.gravityFirst ? poses : undefined} onSecondaryImpact={onSecondaryImpact} />)}
      {activeBatches.map(([key, items]) =>
        <ActiveShardBatch key={key} items={items} poses={poses} playbackRate={playbackRate} />)}
      {batches.map(([key, items]) =>
        <PassiveBatch key={key} items={items} pool={pool} />)}
    </>
  );
});
