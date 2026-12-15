import { useEffect, useState } from "react";
import { Group, Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** One network decode per GLB, shared geometries/materials. Instances clone only scene nodes. */
const pending = new Map<string, Promise<Group>>();
const warned = new Set<string>();

export function fetchM3GLB(url: string): Promise<Group> {
  let request = pending.get(url);
  if (!request) {
    request = new Promise<Group>((resolve, reject) => {
      new GLTFLoader().load(url, (gltf) => {
        gltf.scene.traverse((item) => {
          if (item instanceof Mesh) {
            if (item.geometry && !item.geometry.attributes.normal) {
              item.geometry.computeVertexNormals();
            }
            item.castShadow = false;
            item.receiveShadow = false;
          }
        });
        resolve(gltf.scene);
      }, undefined, reject);
    });
    pending.set(url, request);
    // Allow retry if offline during first attempt. Throttle logging by URL.
    request.catch(() => pending.delete(url));
  }
  return request;
}

/** Returns null until loaded or on error; callers render original procedural fallback. */
export function useOptionalM3GLB(url: string | null): Group | null {
  const [state, setState] = useState<{ url: string; model: Group | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    fetchM3GLB(url).then((model) => {
      if (live) setState({ url, model });
    }).catch((error: unknown) => {
      if (live) setState({ url, model: null });
      if (!warned.has(url)) {
        warned.add(url);
        console.warn("[M3-G] Asset unavailable; using procedural fallback:", url, error);
      }
    });
    return () => { live = false; };
  }, [url]);
  return state?.url === url ? state.model : null;
}

export function resetM3AssetCache(): void {
  pending.clear();
  warned.clear();
}
