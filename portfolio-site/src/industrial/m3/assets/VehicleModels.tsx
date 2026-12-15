import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import {
  BoxGeometry, Color, CylinderGeometry, Group, MathUtils, Mesh,
  MeshStandardMaterial, Vector3,
} from "three";
import { useOptionalM3GLB } from "./loaders";
import {
  classifyVehicle, vehicleLOD, vehicleScale, VEHICLE_CATALOG, wheelDelta,
} from "./vehicleCatalog";
import type { VehicleKind, VehicleVisualProps } from "./types";

const tire = new CylinderGeometry(1, 1, .43, 12);
const rim = new CylinderGeometry(1, 1, .455, 10);
const lug = new CylinderGeometry(1, 1, .46, 8);
const chassis = new BoxGeometry(1, 1, 1);
const rubber = new MeshStandardMaterial({ color: "#20272a", roughness: .93 });
const alloy = new MeshStandardMaterial({ color: "#8a9595", metalness: .67, roughness: .39 });
const hub = new MeshStandardMaterial({ color: "#414b50", metalness: .6, roughness: .45 });
const glass = new MeshStandardMaterial({ color: "#62838c", metalness: .22, roughness: .25 });
const lamp = new MeshStandardMaterial({ color: "#d6e8dc", emissive: "#b9e2c8", emissiveIntensity: .9 });
const rear = new MeshStandardMaterial({ color: "#883729", emissive: "#e43f25", emissiveIntensity: .24 });
const paintCache = new Map<string, MeshStandardMaterial>();

function paint(color: string): MeshStandardMaterial {
  let m = paintCache.get(color);
  if (!m) {
    m = new MeshStandardMaterial({ color: new Color(color), metalness: .29, roughness: .54 });
    paintCache.set(color, m);
  }
  return m;
}

function WheelMesh({ radius, simple }: { radius: number; simple: boolean }) {
  return (
    <group>
      <mesh geometry={tire} material={rubber} rotation={[Math.PI / 2, 0, 0]} scale={[radius, radius, radius * .72]} castShadow={!simple} />
      <mesh geometry={rim} material={alloy} rotation={[Math.PI / 2, 0, 0]} scale={[radius * .55, radius * .55, radius * .75]} />
      {!simple && <mesh geometry={lug} material={hub} rotation={[Math.PI / 2, 0, 0]} scale={[radius * .19, radius * .19, radius * .78]} />}
    </group>
  );
}

function ModelBody({ kind, color, lod }: { kind: VehicleKind; color: string; lod: 0 | 1 | 2 }) {
  const model = useOptionalM3GLB(lod < 2 ? VEHICLE_CATALOG[kind].path : null);
  const cloned = useMemo(() => {
    if (!model) return null;
    const copy = model.clone(true);
    copy.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      if (node.geometry && !node.geometry.attributes.normal) {
        node.geometry.computeVertexNormals();
      }
      if (!Array.isArray(node.material) && node.material.name === "m3g-painted-panels") {
        node.material = paint(color);
      }
      node.castShadow = lod === 0;
    });
    return copy;
  }, [model, color, lod]);
  if (cloned) return <primitive object={cloned} />;
  const s = VEHICLE_CATALOG[kind];
  const cabLength = kind === "truck" ? s.length * .30 : kind === "van" ? s.length * .70 : s.length * .47;
  const cabinX = kind === "truck" ? s.length * .33 : 0;
  const high = kind === "truck" ? s.height * .69 : kind === "van" ? s.height * .77 : s.height * .75;
  return (
    <group>
      <mesh geometry={chassis} material={paint(color)} position={[0, .82, 0]} scale={[s.length, .72, s.width]} castShadow={lod === 0} />
      <mesh geometry={chassis} material={paint(color)} position={[cabinX, high, 0]} scale={[cabLength, s.height - high / 2, s.width * .85]} castShadow={lod === 0} />
      <mesh geometry={chassis} material={glass} position={[cabinX + cabLength * .21, high * 1.30, 0]} scale={[cabLength * .43, .14, s.width * .9]} />
      {kind === "truck" && <mesh geometry={chassis} material={paint(color)} position={[-s.length * .21, s.height * .64, 0]} scale={[s.length * .57, s.height * .66, s.width * .92]} />}
    </group>
  );
}

/**
 * Non-physical vehicle shell. Never re-parents or moves the traffic actor;
 * reads world displacement after the baseline simulation updates its parent.
 */
export function VehicleAssetModel({
  id, kind: requestedKind, dimensions, color = "#a58e67",
  headlights = false, braking = false, lodBias = 0,
}: VehicleVisualProps) {
  const kind = requestedKind ?? classifyVehicle(id, dimensions);
  const s = VEHICLE_CATALOG[kind];
  const unitScale = useMemo(() => vehicleScale(kind, dimensions), [kind, dimensions[0], dimensions[1], dimensions[2]]);
  const root = useRef<Group>(null);
  const spinning = useRef<(Group | null)[]>([]);
  const front = useRef<(Group | null)[]>([]);
  const brakeSignal = useRef<Group>(null);
  const previous = useRef(new Vector3());
  const position = useMemo(() => new Vector3(), []);
  const cameraPosition = useMemo(() => new Vector3(), []);
  const initial = useRef(false);
  const lastYaw = useRef(0);
  const lastSpeed = useRef(0);
  const [lod, setLod] = useState<0 | 1 | 2>(0);
  const frame = useRef(0);
  const { camera } = useThree();

  useFrame((_, delta) => {
    const group = root.current;
    if (!group) return;
    group.getWorldPosition(position);
    if (!initial.current) {
      previous.current.copy(position);
      group.getWorldQuaternion(_tmpQuaternion);
      lastYaw.current = Math.atan2(
        2 * (_tmpQuaternion.w * _tmpQuaternion.y + _tmpQuaternion.x * _tmpQuaternion.z),
        1 - 2 * (_tmpQuaternion.y * _tmpQuaternion.y + _tmpQuaternion.z * _tmpQuaternion.z),
      );
      initial.current = true;
    }
    const dist = position.distanceTo(previous.current);
    const safeDistance = dist > Math.max(1.6, 28 * delta) ? 0 : dist;
    const deltaAngle = wheelDelta(safeDistance, s.wheelRadius * unitScale[1], delta);
    for (const spin of spinning.current) if (spin) spin.rotation.z -= deltaAngle;
    const speed = delta > 0 ? safeDistance / delta : 0;
    const stopped = lastSpeed.current > .1 && speed < .02;
    if (brakeSignal.current) brakeSignal.current.visible = braking || stopped;
    lastSpeed.current = MathUtils.lerp(lastSpeed.current, speed, Math.min(1, delta * 6));
    group.getWorldQuaternion(_tmpQuaternion);
    const yaw = Math.atan2(
      2 * (_tmpQuaternion.w * _tmpQuaternion.y + _tmpQuaternion.x * _tmpQuaternion.z),
      1 - 2 * (_tmpQuaternion.y * _tmpQuaternion.y + _tmpQuaternion.z * _tmpQuaternion.z),
    );
    const steeringAngle = MathUtils.clamp(Math.atan2(Math.sin(yaw - lastYaw.current), Math.cos(yaw - lastYaw.current)) * 3, -.34, .34);
    for (const axle of front.current) if (axle) axle.rotation.y = MathUtils.lerp(axle.rotation.y, steeringAngle, Math.min(1, delta * 10));
    lastYaw.current = yaw;
    previous.current.copy(position);
    if (++frame.current % 12 === 0) {
      camera.getWorldPosition(cameraPosition);
      const next = vehicleLOD(position.distanceTo(cameraPosition), lodBias);
      setLod((current) => current === next ? current : next);
    }
  });

  return (
    <group ref={root} name={`m3g-vehicle-${id}`}>
      <group scale={unitScale}>
        {lod < 2 ? <ModelBody kind={kind} color={color} lod={lod} /> :
          <group>
            <mesh geometry={chassis} material={paint(color)} position={[0, s.height * .47, 0]} scale={[s.length, s.height * .65, s.width]} />
            <mesh geometry={chassis} material={glass} position={[.12, s.height * .81, 0]} scale={[s.length * .42, s.height * .34, s.width * .72]} />
          </group>}
        {lod < 2 && [-1, 1].flatMap((side) => [-1, 1].map((end, index) => {
          const i = (side + 1) * 1 + index;
          return (
            <group key={`${side}-${end}`} position={[end * s.wheelX, s.axleY, side * s.wheelZ]}
              ref={end === 1 ? (node) => { front.current[i] = node; } : undefined}>
              <group ref={(node) => { spinning.current[i] = node; }}>
                <WheelMesh radius={s.wheelRadius} simple={lod === 1} />
              </group>
            </group>
          );
        }))}
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh material={lamp} geometry={chassis} position={[s.length / 2 + .04, s.height * .55, side * s.width * .38]} scale={[.05, .15, .19]} />
            <mesh material={rear} geometry={chassis} position={[-s.length / 2 - .04, s.height * .55, side * s.width * .38]} scale={[.05, .17, .21]} />
          </group>
        ))}
        <group ref={brakeSignal} visible={braking}>
          {[-1, 1].map((side) => (
            <mesh key={side} geometry={chassis} position={[-s.length / 2 - .085, s.height * .55, side * s.width * .38]} scale={[.05, .16, .18]}>
              <meshBasicMaterial color="#ff3924" toneMapped={false} />
            </mesh>
          ))}
        </group>
        {headlights && lod === 0 && [-1, 1].map((side) => (
          <mesh key={side} geometry={chassis} position={[s.length / 2 + .07, s.height * .55, side * s.width * .38]} scale={[.06, .11, .14]}>
            <meshBasicMaterial color="#fff6d0" toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// Reusable frame-space temporary; useFrame runs on the main render thread.
import { Quaternion } from "three";
const _tmpQuaternion = new Quaternion();
