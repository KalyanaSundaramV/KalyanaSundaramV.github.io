import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  CuboidCollider,
  RigidBody,
  type CollisionEnterPayload,
  type RapierRigidBody,
} from '@react-three/rapier';
import { Euler, Quaternion, Vector3 } from 'three';
import type { BuildingPartSpec } from '../../../lib/destruction';
import type { CompoundClusterSpec } from './compoundCluster';
import type { Vec3 } from './types';

export interface CompoundClusterSplitEvent {
  readonly clusterId: string;
  readonly members: readonly {
    readonly part: BuildingPartSpec;
    readonly worldPosition: Vec3;
    readonly worldQuaternion: [number, number, number, number];
    readonly linearVelocity: Vec3;
    readonly angularVelocity: Vec3;
  }[];
}

export interface CompoundSecondaryImpactEvent {
  readonly clusterId: string;
  readonly targetPartId: string | null;
  readonly contactPoint: Vec3;
  readonly impactDirection: Vec3;
  readonly impactSpeed: number;
  readonly bodyMass: number;
  readonly dropHeight: number;
}

const _q = new Quaternion();
const _v = new Vector3();
const _worldPos = new Vector3();
const _angVel = new Vector3();
const _linVel = new Vector3();
const _tangential = new Vector3();
const _memberQ = new Quaternion();
const _memberEuler = new Euler();

/**
 * Renders a connected failing structural section as ONE dynamic Rapier rigid body
 * positioned at its true center of mass with compound `CuboidCollider`s.
 * Gravity and surviving contact geometry naturally generate overturning rotation;
 * high-impulse collisions trigger secondary impact damage and bond-break splitting.
 */
export function CompoundClusterBody({
  spec,
  renderMember,
  onSecondaryImpact,
  onSplitCluster,
  canSplitCluster,
  onBodyActiveChange,
  onHazardUpdate,
  onHazardRemove,
}: {
  spec: CompoundClusterSpec;
  renderMember: (part: BuildingPartSpec) => ReactNode;
  onSecondaryImpact?: (event: CompoundSecondaryImpactEvent) => boolean;
  onSplitCluster?: (event: CompoundClusterSplitEvent) => void;
  canSplitCluster?: (spec: CompoundClusterSpec) => boolean;
  onBodyActiveChange?: (active: boolean) => void;
  onHazardUpdate?: (id: string, x: number, z: number, radius: number) => void;
  onHazardRemove?: (id: string) => void;
}) {
  const body = useRef<RapierRigidBody>(null);
  const hasSplit = useRef(false);
  const countedActive = useRef(false);
  const hazardTick = useRef(0);
  const lastSpeed = useRef(0);
  const preImpactVelocity = useRef<Vec3>([0, 0, 0]);
  const startY = spec.centerOfMass[1];
  const hazardId = `compound-${spec.id}`;

  const onActiveRef = useRef(onBodyActiveChange);
  onActiveRef.current = onBodyActiveChange;
  const onSplitRef = useRef(onSplitCluster);
  onSplitRef.current = onSplitCluster;
  const onImpactRef = useRef(onSecondaryImpact);
  onImpactRef.current = onSecondaryImpact;

  useEffect(() => {
    if (!countedActive.current) {
      countedActive.current = true;
      onActiveRef.current?.(true);
    }
    return () => {
      onHazardRemove?.(hazardId);
      if (countedActive.current) {
        countedActive.current = false;
        onActiveRef.current?.(false);
      }
    };
  }, [hazardId, onHazardRemove]);

  const emitSplit = () => {
    if (hasSplit.current || !body.current || !onSplitRef.current || canSplitCluster?.(spec) === false) return;
    hasSplit.current = true;
    const current = body.current;
    const t = current.translation();
    const r = current.rotation();
    const lv = current.linvel();
    const av = current.angvel();
    _q.set(r.x, r.y, r.z, r.w);
    _linVel.set(lv.x, lv.y, lv.z);
    _angVel.set(av.x, av.y, av.z);

    const members = spec.members.map((m) => {
      _v.set(m.localPosition[0], m.localPosition[1], m.localPosition[2]).applyQuaternion(_q);
      _worldPos.set(t.x + _v.x, t.y + _v.y, t.z + _v.z);
      // Rigid-body point velocity v_p = v_cm + omega x r
      _tangential.crossVectors(_angVel, _v).add(_linVel);
      _memberEuler.set(...m.part.rotation);
      _memberQ.setFromEuler(_memberEuler).premultiply(_q);
      return {
        part: m.part,
        worldPosition: [_worldPos.x, _worldPos.y, _worldPos.z] as Vec3,
        worldQuaternion: [_memberQ.x, _memberQ.y, _memberQ.z, _memberQ.w] as [number, number, number, number],
        linearVelocity: [_tangential.x, _tangential.y, _tangential.z] as Vec3,
        angularVelocity: [av.x, av.y, av.z] as Vec3,
      };
    });
    onHazardRemove?.(hazardId);
    if (countedActive.current) {
      countedActive.current = false;
      onActiveRef.current?.(false);
    }
    onSplitRef.current?.({ clusterId: spec.id, members });
  };

  useFrame(() => {
    if (hasSplit.current || !body.current) return;
    hazardTick.current = (hazardTick.current + 1) % 4;
    const current = body.current;
    const at = current.translation();
    if (hazardTick.current === 0)
      onHazardUpdate?.(hazardId, at.x, at.z, Math.min(6, spec.boundingRadius * 0.65));
    const lv = current.linvel();
    const speed = Math.hypot(lv.x, lv.y, lv.z);
    const dropHeight = Math.max(0, startY - at.y);
    // Catch hard ground deceleration even if collision contact was grazed.
    if (dropHeight >= 1.1 && lastSpeed.current - speed > 3.1) {
      emitSplit();
      return;
    }
    lastSpeed.current = speed;
    preImpactVelocity.current[0] = lv.x;
    preImpactVelocity.current[1] = lv.y;
    preImpactVelocity.current[2] = lv.z;
  });

  const handleCollisionEnter = (payload: CollisionEnterPayload) => {
    if (hasSplit.current || !body.current) return;
    const current = body.current;
    const at = current.translation();
    const lv = current.linvel();
    const currentSpeed = Math.hypot(lv.x, lv.y, lv.z);
    const previous = preImpactVelocity.current;
    const direction = lastSpeed.current > currentSpeed ? previous : [lv.x, lv.y, lv.z];
    const speed = Math.max(lastSpeed.current, currentSpeed);
    const dropHeight = Math.max(0, startY - at.y);
    const otherData = payload.other.rigidBodyObject?.userData as
      | { buildingPartId?: string }
      | undefined;
    const targetPartId = otherData?.buildingPartId ?? null;
    const norm = Math.hypot(direction[0], direction[1], direction[2]) || 1;
    // Rapier exposes the world-space solver contact point when one exists.
    // The guarded fallback retains compatibility with contact-only payloads.
    const manifold = (payload as CollisionEnterPayload & { manifold?: {
      numSolverContacts?: () => number;
      solverContactPoint?: (index: number) => { x: number; y: number; z: number } | null;
    } }).manifold;
    const contact = (manifold?.numSolverContacts?.() ?? 0) > 0
      ? manifold?.solverContactPoint?.(0) : null;
    const shouldSplit = onImpactRef.current?.({
      clusterId: spec.id,
      targetPartId,
      contactPoint: contact ? [contact.x, contact.y, contact.z] : [at.x, at.y, at.z],
      impactDirection: [direction[0] / norm, direction[1] / norm, direction[2] / norm],
      impactSpeed: speed,
      bodyMass: spec.totalMass,
      dropHeight,
    });
    if (shouldSplit) {
      emitSplit();
    }
  };

  return (
    <RigidBody
      ref={body}
      type="dynamic"
      colliders={false}
      position={spec.centerOfMass}
      restitution={0.03}
      friction={0.78}
      linearDamping={0.22}
      angularDamping={0.32}
      gravityScale={1.0}
      canSleep
      userData={{ compoundClusterId: spec.id }}
      onCollisionEnter={handleCollisionEnter}
      onSleep={() => {
        if (countedActive.current) {
          countedActive.current = false;
          onActiveRef.current?.(false);
        }
      }}
      onWake={() => {
        if (!hasSplit.current && !countedActive.current) {
          countedActive.current = true;
          onActiveRef.current?.(true);
        }
      }}
    >
      {spec.members.map((member) => (
        <CuboidCollider
          key={member.part.id}
          args={member.halfExtents}
          position={member.localPosition}
          rotation={member.part.rotation}
          mass={Math.max(1, member.mass * 0.02)}
          friction={0.78}
          restitution={0.03}
        />
      ))}
      {spec.members.map((member) => (
        <group
          key={`vis:${member.part.id}`}
          position={member.localPosition}
          rotation={member.part.rotation}
        >
          {renderMember(member.part)}
        </group>
      ))}
    </RigidBody>
  );
}
