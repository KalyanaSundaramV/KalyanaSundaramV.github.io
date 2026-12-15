import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BoxGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial,
  Quaternion, SphereGeometry, TorusGeometry, Vector3,
} from "three";
import { clearRigYaw, RIG_FOOTPRINTS } from "../../../lib/destruction";
import {
  breakerStroke, CRANE, craneCableLength, craneSwingAngle,
  crusherCarriageX, crusherJawGap,
} from "./machineKinematics";
import type { M3Vec3, MachineVisualProps } from "./types";

const gold = new MeshStandardMaterial({ color: "#caa052", roughness: .48, metalness: .34 });
const goldDark = new MeshStandardMaterial({ color: "#8d6c3a", roughness: .62, metalness: .45 });
const graphite = new MeshStandardMaterial({ color: "#343d42", roughness: .57, metalness: .61 });
const darkSteel = new MeshStandardMaterial({ color: "#4e5b61", roughness: .4, metalness: .77 });
const rubber = new MeshStandardMaterial({ color: "#252c2c", roughness: .91 });
const glass = new MeshStandardMaterial({ color: "#688e99", roughness: .22, metalness: .21 });
const copper = new MeshStandardMaterial({ color: "#a86842", roughness: .45, metalness: .57 });
const red = new MeshStandardMaterial({ color: "#b33f30", roughness: .72, metalness: .1 });
const beamGeometry = new CylinderGeometry(1, 1, 1, 8);
const boxGeometry = new BoxGeometry(1, 1, 1);
const ballGeometry = new SphereGeometry(1, 18, 12);
const ballastRing = new TorusGeometry(.68, .05, 6, 18);
const plasmaRing = new TorusGeometry(.48, .055, 5, 12);
const blastRingGeometry = new TorusGeometry(.26, .075, 6, 22);
const unitUp = new Vector3(0, 1, 0);
const vA = new Vector3(), vB = new Vector3(), vC = new Vector3();
const qBeam = new Quaternion();

function setBeam(mesh: Mesh | null, a: M3Vec3, b: M3Vec3, radius: number) {
  if (!mesh) return;
  vA.set(...a);
  vB.set(...b);
  vC.copy(vB).sub(vA);
  const length = vC.length();
  mesh.position.copy(vA).addScaledVector(vC, .5);
  mesh.quaternion.copy(qBeam.setFromUnitVectors(unitUp, vC.multiplyScalar(1 / Math.max(1e-6, length))));
  mesh.scale.set(radius, length, radius);
}

function Beam({ a, b, r = .14, material = gold }: {
  a: M3Vec3; b: M3Vec3; r?: number; material?: MeshStandardMaterial;
}) {
  const from = useMemo(() => new Vector3(...a), [a[0], a[1], a[2]]);
  const to = useMemo(() => new Vector3(...b), [b[0], b[1], b[2]]);
  const direction = to.clone().sub(from);
  const length = direction.length();
  const midpoint = from.add(to).multiplyScalar(.5);
  const rotation = new Quaternion().setFromUnitVectors(unitUp, direction.normalize());
  return <mesh geometry={beamGeometry} material={material} position={midpoint} quaternion={rotation} scale={[r, length, r]} castShadow />;
}

function TrackBase({ at, long = 3.25 }: { at: M3Vec3; long?: number }) {
  return (
    <group position={at}>
      <mesh geometry={boxGeometry} material={gold} position={[0, 1.04, 0]} scale={[long * .78, .75, 1.85]} castShadow />
      {[-1, 1].map((side) => (
        <group key={side} position={[0, 0, side * 1.05]}>
          <mesh geometry={boxGeometry} material={rubber} position={[0, .44, 0]} scale={[long, .62, .47]} castShadow />
          {[-1, -.5, 0, .5, 1].map((n) => (
            <mesh key={n} geometry={beamGeometry} material={darkSteel}
              position={[n * long * .38, .41, side * .255]}
              rotation={[Math.PI / 2, 0, 0]} scale={[.26, .09, .26]} />
          ))}
          {Array.from({ length: 10 }, (_, i) => (
            <mesh key={`tread-${i}`} geometry={boxGeometry} material={graphite}
              position={[-long * .46 + i * long * .102, .105, 0]}
              scale={[.055, .12, .53]} />
          ))}
        </group>
      ))}
    </group>
  );
}

function CraneVisual({ pulse, target, playbackRate, scene }: MachineVisualProps) {
  const root = useRef<Group>(null);
  const pendulum = useRef<Group>(null);
  const start = useRef(-1e5);
  const yaw = useRef(0);
  const { camera } = useThree();
  const cable = craneCableLength();
  useEffect(() => {
    if (pulse <= 0) return;
    const dx = camera.position.x - target[0];
    const dz = camera.position.z - target[2];
    yaw.current = clearRigYaw(scene, [target[0], target[1], target[2]], Math.atan2(-dz, dx), RIG_FOOTPRINTS.crane);
    start.current = performance.now() * .001;
  }, [camera, pulse, target, scene]);
  useFrame(() => {
    if (!root.current || !pendulum.current) return;
    const elapsed = (performance.now() * .001 - start.current) * playbackRate;
    root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < 1.42;
    if (!root.current.visible) return;
    root.current.position.set(target[0], 0, target[2]);
    root.current.rotation.y = yaw.current;
    pendulum.current.rotation.z = craneSwingAngle(elapsed);
  });
  const tip: M3Vec3 = [CRANE.tipX, target[1] + CRANE.tipYAboveTarget, 0];
  return (
    <group ref={root} visible={false} name="m3g-crane-visual">
      <TrackBase at={[8.8, 0, 4.1]} long={3.6} />
      <group position={[8.8, 1.25, 4.1]}>
        <mesh material={gold} geometry={boxGeometry} scale={[2.3, .28, 2.18]} castShadow />
        <mesh material={gold} geometry={boxGeometry} position={[.39, .82, 0]} scale={[1.4, 1.4, 1.74]} castShadow />
        <mesh material={glass} geometry={boxGeometry} position={[.98, 1.05, -.03]} scale={[.09, .84, 1.43]} />
        <mesh material={graphite} geometry={boxGeometry} position={[-.82, .38, 0]} scale={[.6, .67, 1.35]} />
        <mesh material={darkSteel} geometry={beamGeometry} position={[-.83, 1.42, .45]} scale={[.11, .76, .11]} />
        <mesh material={graphite} geometry={beamGeometry} position={[0, -.13, 0]} scale={[.58, .24, .58]} />
      </group>
      {[-.35, .35].map((z) => (
        <group key={z}>
          <Beam a={[8.45, 1.88, 4.1 + z]} b={[tip[0], tip[1], z]} r={.18} />
          <Beam a={[8.43, 1.88, 4.1 + z]} b={[tip[0] + .25, tip[1] - .28, z]} r={.08} material={goldDark} />
        </group>
      ))}
      {Array.from({ length: 6 }, (_, i) => {
        const t = (i + 1) / 7;
        const a: M3Vec3 = [MathUtils.lerp(8.45, tip[0], t), MathUtils.lerp(1.88, tip[1], t), -.35];
        const b: M3Vec3 = [a[0], a[1], .35];
        return <Beam key={i} a={a} b={b} r={.055} material={goldDark} />;
      })}
      <Beam a={[8.32, 1.98, 4.34]} b={[6.74, 3.43, 2.15]} r={.19} material={graphite} />
      <Beam a={[8.28, 2.02, 4.34]} b={[6.74, 3.43, 2.15]} r={.085} material={darkSteel} />
      <group ref={pendulum} position={tip}>
        <mesh geometry={beamGeometry} material={darkSteel} position={[0, -cable / 2, 0]} scale={[.045, cable, .045]} />
        <mesh geometry={ballGeometry} material={graphite} castShadow position={[0, -cable, 0]} scale={[.82, .82, .82]} />
        <mesh geometry={ballastRing} material={darkSteel} rotation={[Math.PI / 2, 0, 0]} position={[0, -cable, 0]} />
        <mesh geometry={beamGeometry} material={darkSteel} position={[0, -cable + .86, 0]} scale={[.13, .25, .13]} />
        {[0,1,2,3].map((i) => {
          const theta = i * Math.PI / 2;
          return <mesh key={i} geometry={ballGeometry} material={goldDark}
            position={[Math.cos(theta) * .78, -cable, Math.sin(theta) * .78]} scale={[.065, .065, .065]} />;
        })}
      </group>
    </group>
  );
}

function CrusherVisual({ pulse, target, playbackRate, scene }: MachineVisualProps) {
  const root = useRef<Group>(null);
  const boom = useRef<Mesh>(null);
  const stick = useRef<Mesh>(null);
  const piston = useRef<Mesh>(null);
  const pistonRod = useRef<Mesh>(null);
  const hose = useRef<Mesh>(null);
  const jaw = useRef<Group>(null);
  const topJaw = useRef<Group>(null);
  const bottomJaw = useRef<Group>(null);
  const yaw = useRef(0);
  const start = useRef(-1e5);
  const { camera } = useThree();
  const contactY = Math.max(1.26, target[1]);
  useEffect(() => {
    if (pulse <= 0) return;
    const dx = camera.position.x - target[0];
    const dz = camera.position.z - target[2];
    yaw.current = clearRigYaw(scene, [target[0], target[1], target[2]], Math.atan2(-dz, dx), RIG_FOOTPRINTS.crusher);
    start.current = performance.now() * .001;
  }, [pulse, target, camera, scene]);
  useFrame(() => {
    if (!root.current || !jaw.current) return;
    const elapsed = (performance.now() * .001 - start.current) * playbackRate;
    root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < 4.25;
    if (!root.current.visible) return;
    root.current.position.set(target[0], 0, target[2]);
    root.current.rotation.y = yaw.current;
    const x = crusherCarriageX(elapsed);
    const extension = MathUtils.clamp((5.15 - x) / 4.51, 0, 1);
    const elbow: M3Vec3 = [4.9 - extension * 1.15, 3.1 + extension * .75, 0];
    const wrist: M3Vec3 = [x + .22, contactY + .20, 0];
    setBeam(boom.current, [6.13, 2.18, 0], elbow, .36);
    setBeam(stick.current, elbow, wrist, .25);
    setBeam(piston.current, [5.76, 1.78, .44], [elbow[0] + .4, elbow[1] - .28, .44], .13);
    setBeam(pistonRod.current, [5.45, 2.05, .48], [elbow[0] + .25, elbow[1] - .22, .48], .065);
    setBeam(hose.current, [6.19, 2.42, -.31], [wrist[0], wrist[1] + .3, -.24], .038);
    jaw.current.position.set(x, contactY, 0);
    const gap = crusherJawGap(elapsed);
    if (topJaw.current) topJaw.current.rotation.z = -gap;
    if (bottomJaw.current) bottomJaw.current.rotation.z = gap;
  });
  return (
    <group ref={root} visible={false} name="m3g-hydraulic-crusher-visual">
      <TrackBase at={[6.4, 0, 0]} long={3.38} />
      <group position={[6.30, 1.27, 0]}>
        <mesh geometry={boxGeometry} material={gold} scale={[2.65, .46, 2.14]} castShadow />
        <mesh geometry={boxGeometry} material={gold} position={[.49, .83, -.34]} scale={[1.32, 1.38, 1.38]} castShadow />
        <mesh geometry={boxGeometry} material={glass} position={[-.23, 1.01, -.36]} scale={[.07, .84, 1.14]} />
        <mesh geometry={boxGeometry} material={graphite} position={[-.87, .28, .46]} scale={[.54, .67, .76]} />
        <mesh geometry={beamGeometry} material={graphite} position={[0, -.35, 0]} scale={[.65, .14, .65]} />
      </group>
      <mesh ref={boom} geometry={beamGeometry} material={gold} castShadow />
      <mesh ref={stick} geometry={beamGeometry} material={goldDark} castShadow />
      <mesh ref={piston} geometry={beamGeometry} material={graphite} />
      <mesh ref={pistonRod} geometry={beamGeometry} material={darkSteel} />
      <mesh ref={hose} geometry={beamGeometry} material={rubber} />
      <group ref={jaw}>
        <mesh geometry={boxGeometry} material={graphite} scale={[.75, .6, 1.04]} castShadow />
        <mesh geometry={beamGeometry} material={copper} position={[.2, .0, .0]} rotation={[Math.PI / 2, 0, 0]} scale={[.32, 1.26, .32]} />
        {[-1, 1].map((side) => (
          <mesh key={side} geometry={beamGeometry} material={darkSteel} position={[.23, 0, side * .46]} scale={[.10, .64, .10]} />
        ))}
        <group ref={topJaw} position={[-.15, .26, 0]}>
          <mesh geometry={boxGeometry} material={darkSteel} position={[-.48, -.08, 0]} scale={[.94, .20, .76]} castShadow />
          {[-.23, .23].map((z) => (
            <mesh key={z} geometry={boxGeometry} material={gold} position={[-.86, -.20, z]} scale={[.18, .25, .17]} />
          ))}
        </group>
        <group ref={bottomJaw} position={[-.15, -.26, 0]}>
          <mesh geometry={boxGeometry} material={darkSteel} position={[-.48, .08, 0]} scale={[.94, .20, .76]} castShadow />
          {[-.23, .23].map((z) => (
            <mesh key={z} geometry={boxGeometry} material={gold} position={[-.86, .20, z]} scale={[.18, .25, .17]} />
          ))}
        </group>
      </group>
    </group>
  );
}

function BreakerVisual({ pulse, target, playbackRate }: MachineVisualProps) {
  const root = useRef<Group>(null);
  const chisel = useRef<Group>(null);
  const start = useRef(-1e5);
  const yaw = useRef(0);
  const { camera } = useThree();
  useEffect(() => {
    if (pulse <= 0) return;
    yaw.current = Math.atan2(-(camera.position.z - target[2]), camera.position.x - target[0]);
    start.current = performance.now() * .001;
  }, [pulse, camera, target]);
  useFrame(() => {
    if (!root.current || !chisel.current) return;
    const elapsed = (performance.now() * .001 - start.current) * playbackRate;
    root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < 1.18;
    if (!root.current.visible) return;
    root.current.position.set(...target);
    root.current.rotation.y = yaw.current;
    chisel.current.position.x = .16 - breakerStroke(elapsed);
  });
  return (
    <group ref={root} visible={false} name="m3g-breaker-visual">
      <group position={[1.27, .26, 0]}>
        <mesh geometry={boxGeometry} material={gold} scale={[1.02, .50, .65]} castShadow />
        <mesh geometry={boxGeometry} material={graphite} position={[.23, .24, 0]} scale={[.52, .35, .60]} />
        {[.18, -.18].map((z) => <mesh key={z} geometry={boxGeometry} material={graphite} position={[.31, -.39, z]} scale={[.22, .38, .12]} />)}
        <mesh geometry={beamGeometry} material={copper} rotation={[0, 0, Math.PI / 2]} position={[-.44, 0, 0]} scale={[.17, .62, .17]} />
        <mesh geometry={boxGeometry} material={darkSteel} position={[-.82, 0, 0]} scale={[.40, .29, .31]} />
        {[-1, 1].map((side) => <mesh key={side} geometry={beamGeometry} material={rubber} position={[-.05, .30, side * .21]} scale={[.045, .46, .045]} />)}
      </group>
      <group ref={chisel}>
        <mesh geometry={beamGeometry} material={darkSteel} rotation={[0, 0, Math.PI / 2]}
          position={[.27, .26, 0]} scale={[.09, .71, .09]} />
        <mesh geometry={boxGeometry} material={darkSteel} position={[-.07, .26, 0]} scale={[.22, .13, .14]} />
      </group>
    </group>
  );
}

function PlasmaVisual({ pulse, target, playbackRate }: MachineVisualProps) {
  const root = useRef<Group>(null);
  const beam = useRef<Mesh>(null);
  const corona = useRef<Group>(null);
  const start = useRef(-1e5);
  const yaw = useRef(0);
  const { camera } = useThree();
  const sourceX = 7;
  useEffect(() => {
    if (pulse <= 0) return;
    yaw.current = Math.atan2(-(camera.position.z - target[2]), camera.position.x - target[0]);
    start.current = performance.now() * .001;
  }, [pulse, camera, target]);
  useFrame(() => {
    if (!root.current) return;
    const elapsed = (performance.now() * .001 - start.current) * playbackRate;
    root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < .9;
    if (!root.current.visible) return;
    root.current.position.set(...target);
    root.current.rotation.y = yaw.current;
    const live = elapsed >= .12 && elapsed < .72;
    if (beam.current) {
      beam.current.visible = live;
      const reach = live ? MathUtils.clamp((elapsed - .12) / .25, .01, 1) : .01;
      beam.current.scale.set(sourceX * reach, .055, .055);
      beam.current.position.x = -sourceX * reach / 2;
    }
    if (corona.current) {
      corona.current.visible = elapsed >= .31 && elapsed < .67;
      const strength = .45 + .25 * Math.sin(elapsed * 55);
      corona.current.scale.setScalar(strength);
      corona.current.rotation.x = elapsed * 8;
    }
  });
  return (
    <group ref={root} visible={false} name="m3g-plasma-cutter-visual">
      <group position={[sourceX, 0, 0]}>
        <mesh geometry={beamGeometry} material={graphite} rotation={[0, 0, Math.PI / 2]} scale={[.31, 1.53, .31]} castShadow />
        <mesh geometry={beamGeometry} material={copper} rotation={[0, 0, Math.PI / 2]} position={[-.85, 0, 0]} scale={[.20, .38, .20]} />
        {[-.26, -.13, 0, .13, .26].map((x) => (
          <mesh key={x} geometry={beamGeometry} material={goldDark} rotation={[0, 0, Math.PI / 2]}
            position={[x, 0, 0]} scale={[.33, .045, .33]} />
        ))}
        <mesh geometry={beamGeometry} material={darkSteel} position={[.4, -.38, 0]} scale={[.1, .66, .14]} />
        <mesh geometry={boxGeometry} material={copper} position={[.26, .20, 0]} scale={[.48, .16, .15]} />
        <mesh ref={beam} geometry={boxGeometry} visible={false} position={[-sourceX / 2, 0, 0]}>
          <meshBasicMaterial color="#79e9f7" toneMapped={false} transparent opacity={.86} depthWrite={false} />
        </mesh>
      </group>
      <group ref={corona} visible={false}>
        <mesh geometry={plasmaRing} rotation={[0, Math.PI / 2, 0]}>
          <meshBasicMaterial color="#67eaff" toneMapped={false} transparent opacity={.94} />
        </mesh>
        {Array.from({ length: 7 }, (_, index) => {
          const angle = index * Math.PI * 2 / 7;
          return <mesh key={index} geometry={boxGeometry}
            position={[.03, Math.cos(angle) * .52, Math.sin(angle) * .52]}
            rotation={[0, 0, angle]} scale={[.05, .42, .025]}>
            <meshBasicMaterial color={index % 2 ? "#ffd186" : "#9ff7ff"} toneMapped={false} />
          </mesh>;
        })}
      </group>
    </group>
  );
}

function ExplosiveVisual({ pulse, target, playbackRate }: MachineVisualProps) {
  const root = useRef<Group>(null);
  const blastRing = useRef<Group>(null);
  const fuse = useRef<Group>(null);
  const start = useRef(-1e5);
  useEffect(() => { if (pulse > 0) start.current = performance.now() * .001; }, [pulse]);
  useFrame(() => {
    if (!root.current) return;
    const elapsed = (performance.now() * .001 - start.current) * playbackRate;
    root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < .92;
    if (!root.current.visible) return;
    root.current.position.set(...target);
    if (fuse.current) fuse.current.visible = elapsed < .52 && Math.floor(elapsed * 18) % 2 === 0;
    if (blastRing.current) {
      blastRing.current.visible = elapsed > .46 && elapsed < .9;
      blastRing.current.scale.setScalar(1 + Math.max(0, elapsed - .46) * 8);
    }
  });
  return (
    <group ref={root} visible={false} name="m3g-explosive-visual">
      <mesh geometry={boxGeometry} material={graphite} position={[0, -.40, 0]} scale={[.78, .1, .49]} />
      {[-.18, 0, .18].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh geometry={beamGeometry} material={red} scale={[.115, .68, .115]} castShadow />
          {[-.22, .22].map((y) => <mesh key={y} geometry={beamGeometry} material={goldDark} position={[0,y,0]} scale={[.117,.045,.117]} />)}
        </group>
      ))}
      <mesh geometry={boxGeometry} material={rubber} scale={[.65,.12,.29]} position={[0,-.12,0]} />
      <Beam a={[0,.37,0]} b={[.10,.61,.05]} r={.018} material={copper} />
      <group ref={fuse} position={[.10,.62,.05]}>
        <mesh geometry={ballGeometry} scale={[.13,.13,.13]}>
          <meshBasicMaterial color="#ffe9ad" toneMapped={false} />
        </mesh>
      </group>
      <group ref={blastRing} visible={false}>
        <mesh geometry={blastRingGeometry} rotation={[Math.PI / 2,0,0]}>
          <meshBasicMaterial color="#ffb34a" toneMapped={false} transparent opacity={.8} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * 1:1 prop swap for V4_M2_10 ToolActor. No rigid bodies, forces,
 * damage callbacks or Rapier colliders are created here.
 */
export function MachineAssetActor(props: MachineVisualProps) {
  switch (props.tool) {
    case "wrecking-ball": return <CraneVisual {...props} />;
    case "crusher": return <CrusherVisual {...props} />;
    case "hammer": return <BreakerVisual {...props} />;
    case "plasma": return <PlasmaVisual {...props} />;
    case "dynamite": return <ExplosiveVisual {...props} />;
  }
}
