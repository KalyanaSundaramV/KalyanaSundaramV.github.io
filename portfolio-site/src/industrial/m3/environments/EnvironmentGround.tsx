import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { EnvironmentDefinition } from "./types";

/** Fixed terrain collider; parent must be INSIDE the keyed shared Physics tree. */
export function EnvironmentGround({
  definition, rain,
}: { definition: EnvironmentDefinition; rain: boolean }) {
  const { groundHeight, groundSize, groundColor } = definition.content.terrain;
  const [x, y, z] = groundSize;
  return (
    <RigidBody type="fixed" colliders={false}>
      <mesh receiveShadow position={[0, groundHeight - y / 2, 0]}>
        <boxGeometry args={groundSize}/>
        <meshStandardMaterial color={groundColor ?? definition.palette.ground} roughness={0.98}/>
      </mesh>
      <CuboidCollider args={[x / 2, y / 2, z / 2]}
        position={[0, groundHeight - y / 2, 0]}
        friction={rain ? 0.2 : undefined}/>
    </RigidBody>
  );
}
