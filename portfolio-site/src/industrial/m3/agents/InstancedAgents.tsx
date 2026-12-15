import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import { distanceXZ, stableUnit } from "./geometry";
import { dimensionsFor, expDamping } from "./vehicleDynamics";
import type { AgentSnapshot } from "./types";
import type { SnapshotSource } from "./avatars";

const SKIN = ["#d8a77e", "#ae795a", "#e2bc96", "#81573f", "#c69066", "#f0cda9"];
const HAIR = ["#282328", "#3d2f27", "#51413a", "#74513e", "#201c21"];
const PANTS = ["#303a49", "#514d4a", "#7c796c", "#374b58", "#574b62"];

function lookSeed(id: string) {
  return Math.floor(stableUnit(id) * 10000);
}

// Reusable scratch transforms so the central animation frame performs ZERO heap allocations.
const _matRoot = new Matrix4();
const _matTrunk = new Matrix4();
const _matLimb = new Matrix4();
const _matPart = new Matrix4();
const _matFinal = new Matrix4();
const _matHead = new Matrix4();
const _pos = new Vector3();
const _scl = new Vector3();
const _euler = new Euler();
const _quat = new Quaternion();
const _zeroMat = new Matrix4().makeScale(0, 0, 0);

function composeInto(
  out: Matrix4,
  px: number, py: number, pz: number,
  rx: number, ry: number, rz: number,
  sx: number, sy: number, sz: number,
) {
  _pos.set(px, py, pz);
  _euler.set(rx, ry, rz, "XYZ");
  _quat.setFromEuler(_euler);
  _scl.set(sx, sy, sz);
  return out.compose(_pos, _quat, _scl);
}

const MOVING_STATES = new Set(["walking", "crossing", "fleeing", "returning", "avoiding"]);

interface PedMeta {
  readonly id: string;
  readonly seedUnit: number;
  readonly height: number;
  readonly headScale: number;
  readonly jacket: boolean;
  readonly shirt: string;
  readonly skin: string;
  readonly hair: string;
  readonly pants: string;
}

/**
 * GPU-instanced renderer for all pedestrians in the Industrial district.
 * Replaces 36 × 14 separate meshes + 36 useFrame hooks (~500 draw calls) with
 * 9 shared InstancedMeshes driven by a single zero-allocation useFrame loop.
 */
export function InstancedPedestrians({
  pedestrians,
  snapshots,
}: {
  pedestrians: readonly AgentSnapshot[];
  snapshots: SnapshotSource;
}) {
  const { camera } = useThree();
  const count = pedestrians.length;

  const meta = useMemo<PedMeta[]>(() => pedestrians.map((p) => {
    const u = stableUnit(p.id);
    const seed = lookSeed(p.id);
    return {
      id: p.id,
      seedUnit: u,
      height: 0.91 + (seed % 8) * 0.026,
      headScale: 0.94 + (seed % 5) * 0.022,
      jacket: seed % 5 === 0,
      shirt: p.color,
      skin: SKIN[seed % SKIN.length],
      hair: HAIR[(seed >> 3) % HAIR.length],
      pants: PANTS[(seed >> 6) % PANTS.length],
    };
  }), [pedestrians]);

  const motionState = useRef<Float32Array>(new Float32Array(0));
  const idleClocks = useRef<Float32Array>(new Float32Array(0));
  const poseCounters = useRef<Uint8Array>(new Uint8Array(0));

  useEffect(() => {
    motionState.current = new Float32Array(count);
    idleClocks.current = new Float32Array(count);
    poseCounters.current = new Uint8Array(count);
  }, [count]);

  const resources = useMemo(() => {
    const unitBox = new BoxGeometry(1, 1, 1);
    const armCap = new CapsuleGeometry(0.095, 0.36, 3, 6);
    const handSph = new SphereGeometry(0.083, 7, 5);
    const headSph = new SphereGeometry(0.205, 9, 7);
    const hairSph = new SphereGeometry(0.21, 8, 6);
    const eyeSph = new SphereGeometry(0.018, 5, 4);
    const legCap = new CapsuleGeometry(0.108, 0.54, 3, 6);

    const clothMat = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.94 });
    const jacketMat = new MeshStandardMaterial({ color: "#c8bb9e", roughness: 0.92 });
    const skinMat = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.88 });
    const hairMat = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.92 });
    const eyeMat = new MeshStandardMaterial({ color: "#251f1b", roughness: 0.6 });
    const pantsMat = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 });
    const shoeMat = new MeshStandardMaterial({ color: "#39373a", roughness: 0.92 });

    return {
      unitBox, armCap, handSph, headSph, hairSph, eyeSph, legCap,
      clothMat, jacketMat, skinMat, hairMat, eyeMat, pantsMat, shoeMat,
    };
  }, []);

  useEffect(() => () => {
    resources.unitBox.dispose();
    resources.armCap.dispose();
    resources.handSph.dispose();
    resources.headSph.dispose();
    resources.hairSph.dispose();
    resources.eyeSph.dispose();
    resources.legCap.dispose();
    resources.clothMat.dispose();
    resources.jacketMat.dispose();
    resources.skinMat.dispose();
    resources.hairMat.dispose();
    resources.eyeMat.dispose();
    resources.pantsMat.dispose();
    resources.shoeMat.dispose();
  }, [resources]);

  const torsoRef = useRef<InstancedMesh>(null);
  const jacketRef = useRef<InstancedMesh>(null);
  const armRef = useRef<InstancedMesh>(null);
  const handRef = useRef<InstancedMesh>(null);
  const headRef = useRef<InstancedMesh>(null);
  const hairRef = useRef<InstancedMesh>(null);
  const eyeRef = useRef<InstancedMesh>(null);
  const legRef = useRef<InstancedMesh>(null);
  const shoeRef = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    if (count === 0) return;
    const c = new Color();
    for (let i = 0; i < count; i++) {
      const m = meta[i];
      c.set(m.shirt);
      torsoRef.current?.setColorAt(i, c);
      armRef.current?.setColorAt(i * 2, c);
      armRef.current?.setColorAt(i * 2 + 1, c);

      c.set(m.skin);
      headRef.current?.setColorAt(i, c);
      handRef.current?.setColorAt(i * 2, c);
      handRef.current?.setColorAt(i * 2 + 1, c);

      c.set(m.hair);
      hairRef.current?.setColorAt(i, c);

      c.set(m.pants);
      legRef.current?.setColorAt(i * 2, c);
      legRef.current?.setColorAt(i * 2 + 1, c);
    }
    if (torsoRef.current?.instanceColor) torsoRef.current.instanceColor.needsUpdate = true;
    if (armRef.current?.instanceColor) armRef.current.instanceColor.needsUpdate = true;
    if (headRef.current?.instanceColor) headRef.current.instanceColor.needsUpdate = true;
    if (handRef.current?.instanceColor) handRef.current.instanceColor.needsUpdate = true;
    if (hairRef.current?.instanceColor) hairRef.current.instanceColor.needsUpdate = true;
    if (legRef.current?.instanceColor) legRef.current.instanceColor.needsUpdate = true;
  }, [count, meta]);

  useFrame((_, delta) => {
    if (count === 0) return;
    const torso = torsoRef.current;
    const jacket = jacketRef.current;
    const arm = armRef.current;
    const hand = handRef.current;
    const head = headRef.current;
    const hair = hairRef.current;
    const eye = eyeRef.current;
    const leg = legRef.current;
    const shoe = shoeRef.current;
    if (!torso || !jacket || !arm || !hand || !head || !hair || !eye || !leg || !shoe) return;

    const dt = Math.min(0.1, Math.max(0, delta));
    const camX = camera.position.x;
    const camZ = camera.position.z;
    const motions = motionState.current;
    const clocks = idleClocks.current;
    const counters = poseCounters.current;

    for (let i = 0; i < count; i++) {
      const m = meta[i];
      const snap = snapshots.current.get(m.id);
      if (!snap) continue;

      clocks[i] += dt;
      const far = distanceXZ([camX, 0, camZ], snap.position) > 36;
      const updatePose = !far || ((counters[i] = (counters[i] + 1) & 3) === 0);
      if (updatePose) {
        const moving = MOVING_STATES.has(snap.state);
        const target = moving ? Math.min(1.12, snap.speed / 1.35) : 0;
        motions[i] += (target - motions[i]) * expDamping(10, dt * (far ? 4 : 1));
      }

      const mot = motions[i];
      const phase = snap.animationPhase;
      const stride = Math.sin(phase) * 0.48 * mot;
      const reaction = snap.state === "reacting" ? -0.64 * snap.reaction : 0;
      const trunkY = 1.11 + 0.018 * Math.abs(Math.sin(phase)) * mot +
        0.004 * Math.sin(clocks[i] * 1.5) * (1 - mot);
      const trunkRoll = snap.state === "fleeing" ? -0.08 * Math.sin(phase) : 0;
      const idle = 1 - mot;
      const headYaw = Math.sin(clocks[i] * 0.73 + m.seedUnit * 8) * 0.17 * idle +
        (snap.state === "crossing" ? 0.08 * Math.sin(phase * 0.3) : 0);
      const headPitch = -0.12 * snap.reaction;

      // Root transform (world position, heading yaw, avatar height scale)
      composeInto(
        _matRoot,
        snap.position[0], snap.position[1], snap.position[2],
        0, snap.heading, 0,
        m.height, m.height, m.height,
      );

      // Trunk transform
      composeInto(_matPart, 0, trunkY, 0, 0, 0, trunkRoll, 1, 1, 1);
      _matTrunk.multiplyMatrices(_matRoot, _matPart);

      // Torso box
      composeInto(_matPart, 0, 0, 0, 0, 0, 0, 0.37, 0.51, 0.22);
      _matFinal.multiplyMatrices(_matTrunk, _matPart);
      torso.setMatrixAt(i, _matFinal);

      // Optional jacket placket
      if (m.jacket) {
        composeInto(_matPart, 0, -0.12, 0.12, 0, 0, 0, 0.31, 0.22, 0.04);
        _matFinal.multiplyMatrices(_matTrunk, _matPart);
        jacket.setMatrixAt(i, _matFinal);
      } else {
        jacket.setMatrixAt(i, _zeroMat);
      }

      // Arms & hands (left = 0, right = 1)
      for (let side = 0; side < 2; side++) {
        const sign = side === 0 ? -1 : 1;
        const swing = (side === 0 ? -stride : stride) * 0.82 + reaction;
        composeInto(_matPart, sign * 0.25, 0.19, 0, swing, 0, 0, 1, 1, 1);
        _matLimb.multiplyMatrices(_matTrunk, _matPart);

        composeInto(_matPart, 0, -0.30, 0, 0, 0, 0, 1, 1, 1);
        _matFinal.multiplyMatrices(_matLimb, _matPart);
        arm.setMatrixAt(i * 2 + side, _matFinal);

        composeInto(_matPart, 0, -0.57, 0, 0, 0, 0, 1, 1, 1);
        _matFinal.multiplyMatrices(_matLimb, _matPart);
        hand.setMatrixAt(i * 2 + side, _matFinal);
      }

      // Head, hair & eyes
      composeInto(_matPart, 0, 0.49, 0.015, headPitch, headYaw, 0, m.headScale, m.headScale, m.headScale);
      _matHead.multiplyMatrices(_matTrunk, _matPart);
      head.setMatrixAt(i, _matHead);

      composeInto(_matPart, 0, 0.155, -0.01, 0, 0, 0, 1, 0.55, 1);
      _matFinal.multiplyMatrices(_matHead, _matPart);
      hair.setMatrixAt(i, _matFinal);

      composeInto(_matPart, -0.069, 0.019, 0.187, 0, 0, 0, 1, 1, 1);
      _matFinal.multiplyMatrices(_matHead, _matPart);
      eye.setMatrixAt(i * 2, _matFinal);

      composeInto(_matPart, 0.069, 0.019, 0.187, 0, 0, 0, 1, 1, 1);
      _matFinal.multiplyMatrices(_matHead, _matPart);
      eye.setMatrixAt(i * 2 + 1, _matFinal);

      // Legs & shoes
      for (let side = 0; side < 2; side++) {
        const sign = side === 0 ? -1 : 1;
        const swing = side === 0 ? stride : -stride;
        composeInto(_matPart, sign * 0.12, 0.83, 0, swing, 0, 0, 1, 1, 1);
        _matLimb.multiplyMatrices(_matRoot, _matPart);

        composeInto(_matPart, 0, -0.39, 0, 0, 0, 0, 1, 1, 1);
        _matFinal.multiplyMatrices(_matLimb, _matPart);
        leg.setMatrixAt(i * 2 + side, _matFinal);

        composeInto(_matPart, 0, -0.76, 0.10, 0, 0, 0, 0.22, 0.12, 0.36);
        _matFinal.multiplyMatrices(_matLimb, _matPart);
        shoe.setMatrixAt(i * 2 + side, _matFinal);
      }
    }

    torso.instanceMatrix.needsUpdate = true;
    jacket.instanceMatrix.needsUpdate = true;
    arm.instanceMatrix.needsUpdate = true;
    hand.instanceMatrix.needsUpdate = true;
    head.instanceMatrix.needsUpdate = true;
    hair.instanceMatrix.needsUpdate = true;
    eye.instanceMatrix.needsUpdate = true;
    leg.instanceMatrix.needsUpdate = true;
    shoe.instanceMatrix.needsUpdate = true;
  });

  if (count === 0) return null;

  return (
    <group name="m3e-instanced-pedestrians">
      <instancedMesh ref={torsoRef} args={[resources.unitBox, resources.clothMat, count]} castShadow frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={jacketRef} args={[resources.unitBox, resources.jacketMat, count]} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={armRef} args={[resources.armCap, resources.clothMat, count * 2]} castShadow frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={handRef} args={[resources.handSph, resources.skinMat, count * 2]} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={headRef} args={[resources.headSph, resources.skinMat, count]} castShadow frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={hairRef} args={[resources.hairSph, resources.hairMat, count]} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={eyeRef} args={[resources.eyeSph, resources.eyeMat, count * 2]} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={legRef} args={[resources.legCap, resources.pantsMat, count * 2]} castShadow frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={shoeRef} args={[resources.unitBox, resources.shoeMat, count * 2]} frustumCulled={false} raycast={() => {}} />
    </group>
  );
}

/**
 * GPU-instanced renderer for all district vehicles (cars, vans, trucks).
 * Replaces 18 × 18+ separate meshes + 36 useFrame hooks (~320 draw calls) with
 * 9 shared InstancedMeshes driven by a single zero-allocation useFrame loop,
 * preserving silhouettes, colors, front steering, wheel spin, headlights, taillights, and brake lights.
 */
export function InstancedVehicles({
  vehicles,
  snapshots,
}: {
  vehicles: readonly AgentSnapshot[];
  snapshots: SnapshotSource;
}) {
  const count = vehicles.length;

  const meta = useMemo(() => vehicles.map((v) => {
    const vehicleClass = v.vehicleClass ?? "car";
    const d = dimensionsFor(vehicleClass);
    const cabLength = vehicleClass === "truck" ? d.length * 0.28 :
      vehicleClass === "van" ? d.length * 0.68 : d.length * 0.51;
    const cabinZ = vehicleClass === "truck" ? d.length * 0.27 : -0.06;
    return {
      id: v.id,
      vehicleClass,
      color: v.color,
      d,
      cabLength,
      cabinZ,
    };
  }), [vehicles]);

  const resources = useMemo(() => {
    const unitBox = new BoxGeometry(1, 1, 1);
    const wheelCyl = new CylinderGeometry(1, 1, 0.16, 12);
    wheelCyl.rotateZ(Math.PI / 2);
    const hubCyl = new CylinderGeometry(0.57, 0.57, 0.171, 10);
    hubCyl.rotateZ(Math.PI / 2);

    const chassisMat = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.60, metalness: 0.18 });
    const cabMat = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.56, metalness: 0.14 });
    const cargoMat = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.68 });
    const glassMat = new MeshStandardMaterial({ color: "#41606b", metalness: 0.27, roughness: 0.35 });
    const tireMat = new MeshStandardMaterial({ color: "#1e2428", roughness: 0.96 });
    const hubMat = new MeshStandardMaterial({ color: "#a5b0b7", metalness: 0.55, roughness: 0.46 });
    const headLightMat = new MeshStandardMaterial({ color: "#fff5cd", emissive: "#b9a782", emissiveIntensity: 0.25 });
    const tailLightMat = new MeshStandardMaterial({ color: "#a83f32", emissive: "#6f2119", emissiveIntensity: 0.17 });
    const brakeMat = new MeshBasicMaterial({ color: "#ff4b37", toneMapped: false });

    return {
      unitBox, wheelCyl, hubCyl,
      chassisMat, cabMat, cargoMat, glassMat, tireMat, hubMat,
      headLightMat, tailLightMat, brakeMat,
    };
  }, []);

  useEffect(() => () => {
    resources.unitBox.dispose();
    resources.wheelCyl.dispose();
    resources.hubCyl.dispose();
    resources.chassisMat.dispose();
    resources.cabMat.dispose();
    resources.cargoMat.dispose();
    resources.glassMat.dispose();
    resources.tireMat.dispose();
    resources.hubMat.dispose();
    resources.headLightMat.dispose();
    resources.tailLightMat.dispose();
    resources.brakeMat.dispose();
  }, [resources]);

  const chassisRef = useRef<InstancedMesh>(null);
  const cabRef = useRef<InstancedMesh>(null);
  const cargoRef = useRef<InstancedMesh>(null);
  const glassRef = useRef<InstancedMesh>(null);
  const wheelRef = useRef<InstancedMesh>(null);
  const hubRef = useRef<InstancedMesh>(null);
  const headLightRef = useRef<InstancedMesh>(null);
  const tailLightRef = useRef<InstancedMesh>(null);
  const brakeLightRef = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    if (count === 0) return;
    const c = new Color();
    for (let i = 0; i < count; i++) {
      c.set(meta[i].color);
      chassisRef.current?.setColorAt(i, c);
      cabRef.current?.setColorAt(i, c);
      cargoRef.current?.setColorAt(i, c);
    }
    if (chassisRef.current?.instanceColor) chassisRef.current.instanceColor.needsUpdate = true;
    if (cabRef.current?.instanceColor) cabRef.current.instanceColor.needsUpdate = true;
    if (cargoRef.current?.instanceColor) cargoRef.current.instanceColor.needsUpdate = true;
  }, [count, meta]);

  useFrame(() => {
    if (count === 0) return;
    const chassis = chassisRef.current;
    const cab = cabRef.current;
    const cargo = cargoRef.current;
    const glass = glassRef.current;
    const wheel = wheelRef.current;
    const hub = hubRef.current;
    const headLight = headLightRef.current;
    const tailLight = tailLightRef.current;
    const brakeLight = brakeLightRef.current;
    if (!chassis || !cab || !cargo || !glass || !wheel || !hub || !headLight || !tailLight || !brakeLight) return;

    for (let i = 0; i < count; i++) {
      const m = meta[i];
      const snap = snapshots.current.get(m.id);
      if (!snap) continue;
      const d = m.d;
      const wheelAngle = snap.wheelAngle ?? 0;
      const steerAngle = snap.steeringAngle ?? 0;
      const braking = Boolean(snap.braking);

      composeInto(_matRoot, snap.position[0], snap.position[1], snap.position[2], 0, snap.heading, 0, 1, 1, 1);

      // Lower chassis
      composeInto(_matPart, 0, d.height * 0.31, 0, 0, 0, 0, d.width * 0.96, d.height * 0.36, d.length);
      _matFinal.multiplyMatrices(_matRoot, _matPart);
      chassis.setMatrixAt(i, _matFinal);

      // Upper cab
      composeInto(_matPart, 0, d.height * 0.63, m.cabinZ, 0, 0, 0, d.width * 0.82, d.height * 0.55, m.cabLength);
      _matFinal.multiplyMatrices(_matRoot, _matPart);
      cab.setMatrixAt(i, _matFinal);

      // Truck cargo box (zero-scaled for non-trucks)
      if (m.vehicleClass === "truck") {
        composeInto(_matPart, 0, d.height * 0.60, -d.length * 0.21, 0, 0, 0, d.width * 0.95, d.height * 0.63, d.length * 0.57);
        _matFinal.multiplyMatrices(_matRoot, _matPart);
        cargo.setMatrixAt(i, _matFinal);
      } else {
        cargo.setMatrixAt(i, _zeroMat);
      }

      // Cabin glazing band
      composeInto(_matPart, 0, d.height * 0.77, m.cabinZ + m.cabLength * 0.04, 0, 0, 0, d.width * 0.83, d.height * 0.22, m.cabLength * 0.81);
      _matFinal.multiplyMatrices(_matRoot, _matPart);
      glass.setMatrixAt(i, _matFinal);

      // Four wheels + hubs (with front steering and rotational spin)
      let wIdx = 0;
      for (let side = -1; side <= 1; side += 2) {
        for (let front = 0; front <= 1; front++) {
          const isFront = front === 1;
          const steer = isFront ? steerAngle : 0;
          composeInto(
            _matPart,
            side * d.track * 0.5,
            d.wheelRadius,
            isFront ? d.frontAxle : d.rearAxle,
            0, steer, 0,
            1, 1, 1,
          );
          _matLimb.multiplyMatrices(_matRoot, _matPart);
          // Scale Y/Z by wheelRadius (cylinder axis is rotated onto X)
          composeInto(_matPart, 0, 0, 0, wheelAngle, 0, 0, 1, d.wheelRadius, d.wheelRadius);
          _matFinal.multiplyMatrices(_matLimb, _matPart);
          wheel.setMatrixAt(i * 4 + wIdx, _matFinal);
          hub.setMatrixAt(i * 4 + wIdx, _matFinal);
          wIdx++;
        }
      }

      // Headlights, taillights, and dynamic brake lights
      for (let sIdx = 0; sIdx < 2; sIdx++) {
        const side = sIdx === 0 ? -1 : 1;
        const lx = side * d.width * 0.36;
        const ly = d.height * 0.41;

        composeInto(_matPart, lx, ly, d.length * 0.502, 0, 0, 0, 0.21, 0.14, 0.05);
        _matFinal.multiplyMatrices(_matRoot, _matPart);
        headLight.setMatrixAt(i * 2 + sIdx, _matFinal);

        composeInto(_matPart, lx, ly, -d.length * 0.502, 0, 0, 0, 0.23, 0.14, 0.055);
        _matFinal.multiplyMatrices(_matRoot, _matPart);
        tailLight.setMatrixAt(i * 2 + sIdx, _matFinal);

        if (braking) {
          composeInto(_matPart, lx, ly, -d.length * 0.535, 0, 0, 0, 0.22, 0.13, 0.035);
          _matFinal.multiplyMatrices(_matRoot, _matPart);
          brakeLight.setMatrixAt(i * 2 + sIdx, _matFinal);
        } else {
          brakeLight.setMatrixAt(i * 2 + sIdx, _zeroMat);
        }
      }
    }

    chassis.instanceMatrix.needsUpdate = true;
    cab.instanceMatrix.needsUpdate = true;
    cargo.instanceMatrix.needsUpdate = true;
    glass.instanceMatrix.needsUpdate = true;
    wheel.instanceMatrix.needsUpdate = true;
    hub.instanceMatrix.needsUpdate = true;
    headLight.instanceMatrix.needsUpdate = true;
    tailLight.instanceMatrix.needsUpdate = true;
    brakeLight.instanceMatrix.needsUpdate = true;
  });

  if (count === 0) return null;

  return (
    <group name="m3e-instanced-vehicles">
      <instancedMesh ref={chassisRef} args={[resources.unitBox, resources.chassisMat, count]} castShadow receiveShadow frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={cabRef} args={[resources.unitBox, resources.cabMat, count]} castShadow receiveShadow frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={cargoRef} args={[resources.unitBox, resources.cargoMat, count]} castShadow receiveShadow frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={glassRef} args={[resources.unitBox, resources.glassMat, count]} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={wheelRef} args={[resources.wheelCyl, resources.tireMat, count * 4]} castShadow frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={hubRef} args={[resources.hubCyl, resources.hubMat, count * 4]} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={headLightRef} args={[resources.unitBox, resources.headLightMat, count * 2]} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={tailLightRef} args={[resources.unitBox, resources.tailLightMat, count * 2]} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={brakeLightRef} args={[resources.unitBox, resources.brakeMat, count * 2]} frustumCulled={false} raycast={() => {}} />
    </group>
  );
}
