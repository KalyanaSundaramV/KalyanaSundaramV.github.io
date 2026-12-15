import { Box3, Group, Material, Mesh, Object3D, Vector3 } from "three";
import { fetchM3GLB } from "./loaders";
import {
  UNITY_MODULAR_ASSET_CATALOG,
  type ModularAssetEntry,
  type ModularPivotConvention,
  type UnityPackCode,
} from "./modularCatalog";

export type ModularLodBand = "near" | "mid" | "far";

export interface ResolvedModularAsset {
  readonly entry: ModularAssetEntry;
  readonly source: "glb" | "procedural-fallback";
  readonly model: Group | null;
  readonly fallbackArchetype: string;
}

export interface InstancedPlacementSpec {
  readonly assetId: string;
  readonly position: readonly [number, number, number];
  readonly rotationY: number;
  readonly scale: readonly [number, number, number];
  readonly ownerPartId?: string;
}

/**
 * Normalizes a loaded Three.js Group to canonical engine units (`unitScale`) and
 * pivot convention (`bottom-center` sits flush on y=0 centered in XZ; `center`
 * centers XYZ at origin). Also guarantees normals and disables default shadow bloat
 * unless explicitly requested by the caller.
 */
export function normalizeModularObject(
  root: Group,
  unitScale = 1,
  pivot: ModularPivotConvention = "bottom-center",
): Group {
  root.scale.setScalar(unitScale);
  root.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(root);
  if (!bounds.isEmpty()) {
    const center = bounds.getCenter(new Vector3());
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= pivot === "bottom-center" ? bounds.min.y : center.y;
  }
  root.traverse((node: Object3D) => {
    if (node instanceof Mesh) {
      if (node.geometry && !node.geometry.attributes.normal) {
        node.geometry.computeVertexNormals();
      }
      node.castShadow = false;
      node.receiveShadow = true;
    }
  });
  root.updateMatrixWorld(true);
  return root;
}

export function selectModularLod(
  entry: Pick<ModularAssetEntry, "lodDistances">,
  cameraDistance: number,
): ModularLodBand {
  const [nearMax, midMax] = entry.lodDistances;
  if (cameraDistance <= nearMax) return "near";
  if (cameraDistance <= midMax) return "mid";
  return "far";
}

function disposeObjectTree(root: Object3D): void {
  root.traverse((node: Object3D) => {
    if (node instanceof Mesh) {
      node.geometry?.dispose();
      const mat = node.material as Material | Material[] | undefined;
      if (Array.isArray(mat)) {
        for (const m of mat) m.dispose();
      } else {
        mat?.dispose();
      }
    }
  });
}

/**
 * Shared modular asset registry supporting GLB asset reuse, unit/pivot normalization,
 * deterministic procedural fallbacks when real `.glb` files are absent, and clean
 * resource disposal on scene switch/reset.
 */
export class ModularAssetRegistry {
  private readonly entries = new Map<string, ModularAssetEntry>();
  private readonly cache = new Map<string, Promise<ResolvedModularAsset>>();
  private readonly loadedModels = new Map<string, Group>();
  private readonly glbLoader: (url: string) => Promise<Group>;

  constructor(
    catalog: readonly ModularAssetEntry[] = UNITY_MODULAR_ASSET_CATALOG,
    glbLoader: (url: string) => Promise<Group> = fetchM3GLB,
  ) {
    this.glbLoader = glbLoader;
    for (const entry of catalog) {
      this.entries.set(entry.id, entry);
    }
  }

  register(entry: ModularAssetEntry): void {
    this.entries.set(entry.id, entry);
    this.cache.delete(entry.id);
  }

  get(id: string): ModularAssetEntry | undefined {
    return this.entries.get(id);
  }

  getByCode(code: UnityPackCode): ModularAssetEntry | undefined {
    for (const entry of this.entries.values()) {
      if (entry.code === code) return entry;
    }
    return undefined;
  }

  list(): readonly ModularAssetEntry[] {
    return [...this.entries.values()];
  }

  /**
   * Resolves a modular asset handle. When `assetUrl === null` or loading fails,
   * returns a clean `procedural-fallback` descriptor without throwing or breaking
   * scene rendering.
   */
  resolve(id: string): Promise<ResolvedModularAsset> {
    const entry = this.entries.get(id);
    if (!entry) {
      return Promise.reject(new Error(`Unknown modular asset id: ${id}`));
    }
    const existing = this.cache.get(id);
    if (existing) return existing;

    const task = (async (): Promise<ResolvedModularAsset> => {
      if (!entry.assetUrl) {
        return {
          entry,
          source: "procedural-fallback",
          model: null,
          fallbackArchetype: entry.fallbackArchetype,
        };
      }
      try {
        const raw = await this.glbLoader(entry.assetUrl);
        const normalized = normalizeModularObject(raw.clone(true), entry.unitScale, entry.pivot);
        this.loadedModels.set(id, normalized);
        return {
          entry,
          source: "glb",
          model: normalized,
          fallbackArchetype: entry.fallbackArchetype,
        };
      } catch {
        return {
          entry,
          source: "procedural-fallback",
          model: null,
          fallbackArchetype: entry.fallbackArchetype,
        };
      }
    })();

    this.cache.set(id, task);
    return task;
  }

  /** Groups placement specs by assetId for instanced/batched rendering. */
  groupPlacements(
    placements: readonly InstancedPlacementSpec[],
  ): ReadonlyMap<string, readonly InstancedPlacementSpec[]> {
    const grouped = new Map<string, InstancedPlacementSpec[]>();
    for (const spec of placements) {
      let bucket = grouped.get(spec.assetId);
      if (!bucket) {
        bucket = [];
        grouped.set(spec.assetId, bucket);
      }
      bucket.push(spec);
    }
    return grouped;
  }

  /** Disposes all normalized cached GPU resources and clears resolution promises. */
  dispose(): void {
    for (const model of this.loadedModels.values()) {
      disposeObjectTree(model);
    }
    this.loadedModels.clear();
    this.cache.clear();
  }
}

export const sharedModularAssetRegistry = new ModularAssetRegistry();
