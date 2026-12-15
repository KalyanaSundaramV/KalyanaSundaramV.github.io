import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { InstancedMesh, Object3D, Vector3 } from "three";
import type { ToolId, Vec3 } from "@/lib/destruction";

/** Low-cost, visual-only tool impact effects: no physics bodies or shadow maps.
 * Dynamite produces a distinct brief detonation flash + wider radial spark burst;
 * hammer/plasma remain tight and localized. */
export function IndustrialImpactFX({
  pulse, tool, point, enabled = true,
}: {
  pulse: number; tool: ToolId; point: Vec3; enabled?: boolean;
}) {
  const sparks = useRef<InstancedMesh>(null);
  const flames = useRef<InstancedMesh>(null);
  const elapsed = useRef(-1);

  const dummy = useMemo(() => new Object3D(), []);
  const origin = useMemo(() => new Vector3(), []);

  useLayoutEffect(() => {
    for (const mesh of [sparks.current, flames.current]) {
      if (!mesh) continue;
      for (let i = 0; i < mesh.count; i++) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = false;
    }
  }, [dummy]);

  const lastPulse = useRef(0);
  const activePoint = useRef<Vec3>([...point] as Vec3);
  const activeTool = useRef<ToolId>(tool);
  activePoint.current = point;
  activeTool.current = tool;
  const lockedTool = useRef<ToolId>(tool);

  useEffect(() => {
    if (!enabled || pulse <= 0) {
      lastPulse.current = 0;
      elapsed.current = -1;
      if (sparks.current) sparks.current.visible = false;
      if (flames.current) flames.current.visible = false;
    } else if (pulse !== lastPulse.current) {
      lastPulse.current = pulse;
      origin.set(...activePoint.current);
      lockedTool.current = activeTool.current;
      elapsed.current = 0;
    }
  }, [pulse, enabled, origin]);

  useFrame((_, dt) => {
    if (elapsed.current < 0 || !enabled) return;
    elapsed.current += Math.min(dt, 0.05);
    const activeImpactTool = lockedTool.current;
    const start = activeImpactTool === "crusher" ? 0.92
      : activeImpactTool === "wrecking-ball" ? 0.64
      : activeImpactTool === "hammer" ? 0.38
      : activeImpactTool === "dynamite" ? 0.48
      : 0.30;
    const t = elapsed.current - start;
    if (t < 0) return;
    if (t > 1.35) {
      elapsed.current = -1;
      for (const mesh of [sparks.current, flames.current]) {
        if (!mesh) continue;
        mesh.visible = false;
      }
      return;
    }
    const isDynamite = activeImpactTool === "dynamite";
    const isHammer = activeImpactTool === "hammer";
    if (sparks.current) {
      const showSparks = isDynamite || activeImpactTool === "plasma" || isHammer;
      sparks.current.visible = showSparks;
      if (showSparks) {
        const sparkCount = isDynamite ? 12 : isHammer ? 5 : 8;
        const speed = isDynamite ? 4.4 : isHammer ? 1.9 : 3.0;
        const life = isDynamite ? 0.56 : isHammer ? 0.28 : 0.46;
        const scaleBase = isDynamite ? 0.07 : isHammer ? 0.032 : 0.045;
        for (let i = 0; i < sparks.current.count; i++) {
          const active = i < sparkCount;
          const alive = active ? Math.max(0, 1 - t / life) : 0;
          if (alive <= 0) {
            dummy.scale.setScalar(0);
          } else {
            const a = i * 2.39996323;
            const rate = ((i % 5) + 2) / 6;
            dummy.position.set(
              origin.x + Math.cos(a) * t * speed * rate,
              origin.y + (isDynamite ? 2.1 : 1.1) * t - 5.2 * t * t,
              origin.z + Math.sin(a) * t * speed * rate
            );
            dummy.scale.setScalar(alive * scaleBase);
          }
          dummy.updateMatrix();
          sparks.current.setMatrixAt(i, dummy.matrix);
        }
        sparks.current.instanceMatrix.needsUpdate = true;
      }
    }
    if (flames.current) {
      flames.current.visible = isDynamite;
      if (isDynamite) {
        const flashLife = Math.max(0, 1 - t / 0.34);
        for (let i = 0; i < flames.current.count; i++) {
          if (flashLife <= 0) {
            dummy.scale.setScalar(0);
          } else {
            const a = (i * Math.PI) / 2 + 0.35;
            dummy.position.set(
              origin.x + Math.sin(a) * (0.22 + t * 0.55),
              origin.y + 0.14 + t * 0.65,
              origin.z + Math.cos(a) * (0.22 + t * 0.55)
            );
            const r = flashLife * 0.34;
            dummy.scale.set(r, flashLife * 0.58, r);
          }
          dummy.updateMatrix();
          flames.current.setMatrixAt(i, dummy.matrix);
        }
        flames.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <>
      <instancedMesh ref={sparks} args={[undefined, undefined, 12]} frustumCulled={false}
        castShadow={false} raycast={() => {}}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#ffc875" transparent opacity={0.88} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={flames} args={[undefined, undefined, 4]}
        frustumCulled={false} castShadow={false} raycast={() => {}}>
        <coneGeometry args={[0.5, 1, 5]} />
        <meshBasicMaterial color="#ff9d41" transparent opacity={0.72}
          depthWrite={false} toneMapped={false} />
      </instancedMesh>
    </>
  );
}
