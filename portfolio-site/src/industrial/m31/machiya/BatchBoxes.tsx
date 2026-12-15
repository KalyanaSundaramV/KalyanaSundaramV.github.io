import { useLayoutEffect, useRef, useState } from "react";
import { Color, InstancedMesh, Object3D, type Material } from "three";
import { machiyaBox } from "./materials";
import type { BoxInstance } from "./config";

const transform = new Object3D();
const tmpColor = new Color();

/** One GPU draw call per material/type. High-water capacity avoids disposing
 * and reallocating GPU instance buffers as hero accents shrink on damage. */
export function BatchBoxes({
  instances, material, shadows = false,
}: {
  instances: readonly BoxInstance[];
  material: Material;
  shadows?: boolean;
}) {
  const ref = useRef<InstancedMesh>(null);
  const [capacity, setCapacity] = useState(instances.length);
  const activeCapacity = instances.length > capacity ? instances.length : capacity;
  if (instances.length > capacity) setCapacity(instances.length);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.count = instances.length;
    mesh.visible = instances.length > 0;
    if (!instances.length) return;
    const hasColors = instances.some((item) => item.color !== undefined);
    for (let i = 0; i < instances.length; i++) {
      const instance = instances[i];
      transform.position.set(...instance.position);
      transform.rotation.set(instance.pitch ?? 0, instance.yaw ?? 0, instance.roll ?? 0);
      transform.scale.set(...instance.scale);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      if (hasColors) {
        mesh.setColorAt(i, tmpColor.set(instance.color ?? "#ffffff"));
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (hasColors && mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
  }, [instances, material, activeCapacity]);
  // InstancedMesh owns GPU instance attributes; its shared geometry/material do not.
  useLayoutEffect(() => {
    const mesh = ref.current;
    return () => { mesh?.dispose(); };
  }, [activeCapacity, material]);
  if (!activeCapacity) return null;
  return (
    <instancedMesh ref={ref} args={[machiyaBox, material, activeCapacity]}
      frustumCulled castShadow={shadows} receiveShadow dispose={null}
      raycast={() => {}} />
  );
}
