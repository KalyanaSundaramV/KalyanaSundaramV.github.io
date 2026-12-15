import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TextureLoader, type Material, type Object3D, type Texture } from "three";
import type { EnvironmentAsset, EnvironmentAssetSet, EnvironmentTexture } from "./types";

export interface EnvironmentAssetBackend {
  loadModel(asset: EnvironmentAsset): Promise<Object3D>;
  loadTexture(asset: EnvironmentTexture): Promise<Texture>;
}

/** Uses only Three.js already present in V4_M2_10. */
export function createThreeAssetBackend(): EnvironmentAssetBackend {
  const models = new GLTFLoader();
  const textures = new TextureLoader();
  return {
    async loadModel(asset) { return (await models.loadAsync(asset.url)).scene; },
    loadTexture(asset) { return textures.loadAsync(asset.url); },
  };
}
export type LoadedEnvironmentAssets = {
  readonly models: ReadonlyMap<string, Object3D>;
  readonly textures: ReadonlyMap<string, Texture>;
  dispose(): void;
  isDisposed(): boolean;
};

/**
 * Dispose only assets this lease owns. Never dispose Three's global caches or
 * baseline procedural textures; the source scene remains responsible for them.
 */
export function disposeObjectResources(roots: Iterable<Object3D>, textures: Iterable<Texture> = []): void {
  const geometries = new Set<{ dispose(): void }>();
  const materials = new Set<Material>();
  const maps = new Set<Texture>(textures);
  for (const root of roots) {
    root.traverse(object => {
      const mesh = object as Object3D & {
        geometry?: { dispose(): void };
        material?: Material | Material[];
      };
      if (mesh.geometry) geometries.add(mesh.geometry);
      if (mesh.material) {
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          materials.add(material);
        }
      }
    });
  }
  for (const material of materials) {
    // Textures can occur in map, normalMap, roughnessMap, etc.
    for (const item of Object.values(material)) {
      if (item && typeof item === "object" && "isTexture" in item && item.isTexture === true) {
        maps.add(item as Texture);
      }
    }
  }
  geometries.forEach(item => item.dispose());
  materials.forEach(item => item.dispose());
  maps.forEach(item => item.dispose());
}

function abortIfNeeded(signal: AbortSignal | undefined) {
  if (signal?.aborted) throw new Error("Environment asset loading cancelled");
}

/**
 * Wait for ALL in-flight promises to settle even if one fails or a switch is
 * cancelled; otherwise a late GLTF completion could escape without disposal.
 * GLTFLoader.loadAsync has no reliable per-request AbortSignal in V4_M2_10.
 */
export async function loadEnvironmentAssets(
  assets: EnvironmentAssetSet,
  backend: EnvironmentAssetBackend = createThreeAssetBackend(),
  signal?: AbortSignal,
): Promise<LoadedEnvironmentAssets> {
  abortIfNeeded(signal);
  const promises = [
    ...assets.models.map(async model => ({ type: "model" as const, id: model.id, object: await backend.loadModel(model) })),
    ...assets.textures.map(async texture => ({ type: "texture" as const, id: texture.id, object: await backend.loadTexture(texture) })),
  ];
  const results = await Promise.allSettled(promises);
  const models = new Map<string, Object3D>();
  const textures = new Map<string, Texture>();
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    const value = result.value;
    if (value.type === "model") models.set(value.id, value.object);
    else textures.set(value.id, value.object);
  }
  const failure = results.find((item): item is PromiseRejectedResult => item.status === "rejected");
  if (failure || signal?.aborted) {
    disposeObjectResources(models.values(), textures.values());
    if (failure) throw failure.reason;
    throw new Error("Environment asset loading cancelled");
  }
  let disposed = false;
  return {
    models,
    textures,
    isDisposed: () => disposed,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      disposeObjectResources(models.values(), textures.values());
      models.clear();
      textures.clear();
    },
  };
}
