import { useMemo } from "react";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { Object3D } from "three";
import type { EnvironmentAsset, EnvironmentDefinition } from "./types";
import type { LoadedEnvironmentAssets } from "./resources";

export function EnvironmentModelInstance({
  root, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1],
}: {
  root: Object3D;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}) {
  // SkeletonUtils supports skinned actor models as well as regular props.
  // Clones share GPU buffers, disposed once by the session resource lease.
  const object = useMemo(() => clone(root), [root]);
  return <primitive object={object} position={position} rotation={rotation} scale={scale}/>;
}
export function EnvironmentModels({
  definition, resources, roles = ["environment", "prop"],
}: {
  definition: EnvironmentDefinition;
  resources: LoadedEnvironmentAssets;
  roles?: readonly EnvironmentAsset["role"][];
}) {
  return (
    <group>
      {definition.assets.models.filter(asset => roles.includes(asset.role)).map(asset => {
        const root = resources.models.get(asset.id);
        return root ? <EnvironmentModelInstance key={asset.id} root={root}
          position={asset.position} scale={asset.scale} rotation={asset.rotation}/> : null;
      })}
    </group>
  );
}

/** Find reusable vehicle/pedestrian/machine meshes by identifier for existing actors. */
export function sharedEnvironmentModel(
  definition: EnvironmentDefinition,
  resources: LoadedEnvironmentAssets,
  kind: "vehicles" | "pedestrians" | "machines",
  index = 0,
): Object3D | null {
  const id = definition.assets.shared[kind][index];
  return id ? resources.models.get(id) ?? null : null;
}
