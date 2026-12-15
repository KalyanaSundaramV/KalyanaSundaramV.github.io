import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import {
  BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Quaternion,
  SphereGeometry, Vector3,
} from "three";
import { MachineTimeline, cranePose, crusherPose, hammerTipDistance, plasmaReach } from "./kinematics";
import { machineScale, planarGround, planRig } from "./placement";
import { MachineActivationGate, MachineVisualLifecycle } from "./lifecycle";
import { M31_IMPACT_EVENT } from "./types";
import {
  W03_DIAGNOSTIC_BUFFER_LIMIT, W03_DIAGNOSTIC_EVENT, beginContactDiagnostic,
  completeContactDiagnostic, craneContact, crusherContact, estimateContact,
  smallToolContact, upsertContactDiagnostic,
} from "./diagnostics";
import type { ContactContext, ContactDiagnosticRecord, VisualContactEstimate } from "./diagnostics";
import type { MachineryProps, MachineImpactDetail, MachinePoint } from "./types";

// Procedural primitives share one geometry/material set across pulses and environments.
// No GLB download, dynamic rigid bodies, timers or damage calls.
const box = new BoxGeometry(1, 1, 1);
const cylinder = new CylinderGeometry(1, 1, 1, 10);
const ball = new SphereGeometry(1, 22, 16);
const yellow = new MeshStandardMaterial({ color: "#c4a049", metalness: .32, roughness: .51 });
const yellowDark = new MeshStandardMaterial({ color: "#8a6e36", metalness: .46, roughness: .56 });
const slate = new MeshStandardMaterial({ color: "#3d474d", metalness: .67, roughness: .48 });
const dark = new MeshStandardMaterial({ color: "#252b31", metalness: .34, roughness: .75 });
const silver = new MeshStandardMaterial({ color: "#899197", metalness: .78, roughness: .28 });
const glass = new MeshStandardMaterial({ color: "#6e99a6", metalness: .28, roughness: .2 });
const red = new MeshStandardMaterial({ color: "#b23f33", metalness: .05, roughness: .72 });
const up = new Vector3(0, 1, 0);
const aV = new Vector3(), bV = new Vector3(), dV = new Vector3();
const q = new Quaternion();

// Owner-invoked browser-console flag. OFF by default; no polling or frame-level
// math when disabled. The ring buffer and custom event are diagnostics ONLY.
type DiagnosticWindow = Window & {
  __KALYANA_W03_DIAGNOSTICS__?: boolean;
  __KALYANA_W03_CONTACTS__?: ContactDiagnosticRecord[];
};
let diagnosticSequence = 0;
const diagnosticsEnabled = () => typeof window !== "undefined" &&
  (window as DiagnosticWindow).__KALYANA_W03_DIAGNOSTICS__ === true;
function publishDiagnostic(record: ContactDiagnosticRecord) {
  if (typeof window === "undefined") return;
  const target = window as DiagnosticWindow;
  const records = Array.isArray(target.__KALYANA_W03_CONTACTS__)
    ? target.__KALYANA_W03_CONTACTS__
    : (target.__KALYANA_W03_CONTACTS__ = []);
  upsertContactDiagnostic(records, record, W03_DIAGNOSTIC_BUFFER_LIMIT);
  target.dispatchEvent(new CustomEvent(W03_DIAGNOSTIC_EVENT, { detail: record }));
}

function setBeam(mesh: Mesh | null, a: MachinePoint, b: MachinePoint, radius: number) {
  if (!mesh) return;
  aV.set(...a); bV.set(...b); dV.copy(bV).sub(aV);
  const length = Math.max(1e-5, dV.length());
  mesh.position.copy(aV).addScaledVector(dV, .5);
  mesh.quaternion.copy(q.setFromUnitVectors(up, dV.multiplyScalar(1 / length)));
  mesh.scale.set(radius, length, radius);
}
const asPoint = (point: readonly number[]): MachinePoint => [point[0], point[1], point[2]];

function Tracks({ x, length = 3.5 }: { x: number; length?: number }) {
  return <group position={[x, 0, 0]}>
    {[-1, 1].map(side => <group key={side} position={[0, .43, side * 1.04]}>
      <mesh geometry={box} material={dark} scale={[length, .68, .52]} castShadow />
      {[-.39, -.19, 0, .19, .39].map(t => <mesh key={t}
        geometry={cylinder} material={silver} rotation={[Math.PI / 2, 0, 0]}
        position={[t * length, -.025, side * .265]} scale={[.28, .07, .28]} />)}
      {Array.from({ length: 9 }, (_, i) => <mesh key={i}
        geometry={box} material={slate} position={[(i - 4) * length * .105, -.35, 0]}
        scale={[.095, .11, .57]} />)}
    </group>)}
    <mesh geometry={box} material={yellow} position={[0, 1.02, 0]}
      scale={[length * .79, .67, 1.9]} castShadow />
    <mesh geometry={box} material={slate} position={[-.65, 1.62, .08]}
      scale={[1.35, 1.06, 1.5]} castShadow />
    <mesh geometry={box} material={glass} position={[-1.35, 1.62, .08]}
      scale={[.075, .78, 1.25]} />
    <mesh geometry={box} material={yellowDark} position={[.91, 1.39, 0]}
      scale={[.68, .7, 1.65]} castShadow />
  </group>;
}

const NO_RAYCAST = () => {};
function disableGroupRaycast(group: Group | null) {
  if (!group) return;
  group.traverse((obj) => {
    if ((obj as Mesh).isMesh) {
      obj.raycast = NO_RAYCAST;
    }
  });
}

interface Snapshot {
  target: MachinePoint; yaw: number; scale: number; groundY: number; safe: boolean;
  timeline: MachineTimeline;
  armed: boolean;
  pendingDiagnostic?: ContactDiagnosticRecord;
}
function diagnosticContext(snap: Snapshot): ContactContext {
  return { tool: snap.timeline.tool, target: snap.target, yaw: snap.yaw,
    scale: snap.scale, groundY: snap.groundY };
}
function useMachine(p: MachineryProps, rootRef?: RefObject<Group | null>) {
  const { camera, gl } = useThree();
  const latest = useRef(p); latest.current = p;
  const state = useRef<Snapshot | null>(null);
  const activation = useRef<MachineActivationGate | null>(null);
  useEffect(() => {
    disableGroupRaycast(rootRef?.current ?? null);
  }, [rootRef, p.tool]);
  const ground = (x: number, z: number) => {
    const input = latest.current;
    return input.sampleGround ? input.sampleGround(x, z)
      : Number.isFinite(input.groundHeight) ? input.groundHeight! : 0;
  };
  // Only pulses/reset/scene switches repark. Hover updates and orbiting cameras do NOT
  // move the machine while it is swinging, which prevents apparent teleportation.
  useEffect(() => {
    const input = latest.current;
    const target = asPoint(input.target);
    const sample = input.sampleGround ?? planarGround(input.groundHeight);
    const preferred = Math.atan2(-(camera.position.z - target[2]), camera.position.x - target[0]);
    const type = input.tool === "wrecking-ball" ? "crane" : "crusher";
    const plan = planRig(type, target, preferred, input.obstacles ?? [], sample, input.buildingHeight);
    const standingHeight = input.tool === "crusher" || input.tool === "wrecking-ball"
      ? plan.groundY : sample(target[0], target[2]);
    const action = { tool: input.tool, pulse: input.pulse,
      sceneId: input.scene.id, resetToken: input.resetToken };
    if (!activation.current) {
      // M3.1 gas-leak blasts mount conditionally *after* the accepted blast
      // with a fractional pulse. Main tool selection always uses integer pulses.
      const legacyBlastOnMount = input.tool === "dynamite" &&
        Number.isFinite(input.pulse) && input.pulse > 0 && !Number.isInteger(input.pulse);
      activation.current = new MachineActivationGate(action, legacyBlastOnMount);
    } else {
      activation.current.observe(action);
    }
    state.current = { target, yaw: plan.yaw, scale: plan.scale, groundY: standingHeight,
      safe: plan.safe, armed: activation.current.isArmed,
      timeline: new MachineTimeline(input.tool, input.pulse) };
    return () => { state.current = null; };
    // Re-aim on a deliberate tool use, reset, or environment change; not on hover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.tool, p.pulse, p.resetToken, p.scene.id, gl]);
  useEffect(() => {
    const canvas = gl.domElement;
    const onImpact = (event: Event) => {
      const detail = (event as CustomEvent<MachineImpactDetail>).detail;
      if (detail?.type !== M31_IMPACT_EVENT) return;
      const snap = state.current;
      if (!snap?.armed || detail.point.some((v, i) => Math.abs(v - snap.target[i]) > .001)) return;
      // The existing latch always runs, independent of diagnostics.
      const preEventPhase = diagnosticsEnabled() ? snap.timeline.phase : null;
      const accepted = snap.timeline.notifyImpact(detail.pulse, detail.tool);
      if (!accepted || !preEventPhase) return;
      try {
        const estimate = estimateContact(diagnosticContext(snap), preEventPhase, ground);
        const pending = beginContactDiagnostic({
          diagnosticId: `w03-${++diagnosticSequence}`,
          sceneId: latest.current.scene.id,
          tool: detail.tool, strikeId: detail.pulse,
          expectedTargetWorld: snap.target, scheduledDamageWorld: asPoint(detail.point),
          preEventEstimate: estimate, rigSafe: snap.safe,
          damageEventSimulationMs: snap.timeline.elapsed * 1000,
          damageEventMonotonicMs: performance.now(),
        });
        snap.pendingDiagnostic = pending;
        // Event-time entry survives a reset before the next rendered frame.
        publishDiagnostic(pending);
      } catch (error) {
        // An opt-in probe must never prevent the authoritative event latch.
        console.warn("[W03-P01] diagnostic sampling failed", error);
      }
    };
    canvas.addEventListener(M31_IMPACT_EVENT, onImpact);
    return () => canvas.removeEventListener(M31_IMPACT_EVENT, onImpact);
    // Listener lifetime follows canvas, not individual re-park operations.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl]);
  const advance = (delta: number) => {
    // A selection or idle scene is not a strike. Avoid even advancing its
    // private visual timeline until the current session accepted a pulse.
    const snap = state.current;
    if (snap?.armed) snap.timeline.tick(delta, latest.current.playbackRate);
    return snap;
  };
  const captureFrame = (
    snap: Snapshot, sample: (() => VisualContactEstimate) | null,
    unavailableReason: ContactDiagnosticRecord["unavailableReason"] = null,
  ) => {
    const pending = snap.pendingDiagnostic;
    if (!pending) return;
    snap.pendingDiagnostic = undefined;
    let estimate: VisualContactEstimate | null = null;
    try {
      if (sample) estimate = sample();
    } catch (error) {
      console.warn("[W03-P01] visual contact sampling failed", error);
    }
    try {
      publishDiagnostic(completeContactDiagnostic(pending, estimate,
        snap.timeline.elapsed * 1000, performance.now(), unavailableReason));
    } catch (error) {
      // A devtools subscriber/storage override cannot interrupt rendering.
      console.warn("[W03-P01] diagnostic publication failed", error);
    }
  };
  return { advance, ground, captureFrame };
}

function Crane({ input }: { input: MachineryProps }) {
  const root = useRef<Group>(null), chassis = useRef<Group>(null);
  const boom = useRef<Mesh>(null), brace = useRef<Mesh>(null), cable = useRef<Mesh>(null);
  const hammerBall = useRef<Group>(null), tipPin = useRef<Group>(null);
  const { advance, ground, captureFrame } = useMachine(input, root);
  useFrame((_, dt) => {
    const snap = advance(dt);
    if (!snap || !root.current) return;
    root.current.visible = MachineVisualLifecycle.visible("wrecking-ball",
      snap.timeline, snap.armed, snap.safe);
    if (!root.current.visible) {
      captureFrame(snap, null, snap.safe ? "visual-not-rendered" : "rig-hidden");
      return;
    }
    root.current.position.set(snap.target[0], snap.groundY, snap.target[2]);
    root.current.rotation.y = snap.yaw;
    root.current.scale.setScalar(snap.scale);
    if (chassis.current) chassis.current.visible = true; // Only while the active rig is visible.
    const pose = cranePose(snap.target, snap.groundY, snap.scale, snap.yaw, ground, snap.timeline.phase);
    setBeam(boom.current, [8.25, 2.08, 0], pose.tip, .3);
    setBeam(brace.current, [8.7, 1.75, -.35], [pose.tip[0], pose.tip[1] - .18, -.35], .11);
    setBeam(cable.current, pose.tip, pose.ball, .044);
    if (tipPin.current) tipPin.current.position.set(...pose.tip);
    if (hammerBall.current) hammerBall.current.position.set(...pose.ball);
    if (snap.pendingDiagnostic)
      captureFrame(snap, () => craneContact(diagnosticContext(snap), pose));
  });
  return <group ref={root} dispose={null} name="m31-crane" visible={false}>
    <group ref={chassis}>
      <Tracks x={8.35} length={3.65}/>
      <mesh geometry={box} material={yellowDark} position={[8.35, 2.15, 0]} scale={[1.1, .38, 1.65]} castShadow />
      <mesh geometry={cylinder} material={slate} position={[8.45, 2.34, 0]} scale={[.6, .2, .6]} />
    </group>
    <mesh ref={boom} geometry={cylinder} material={yellow} castShadow />
    <mesh ref={brace} geometry={cylinder} material={slate} />
    <group ref={tipPin}>
      <mesh geometry={cylinder} material={silver} rotation={[Math.PI / 2, 0, 0]} scale={[.28, .75, .28]}/>
    </group>
    <mesh ref={cable} geometry={cylinder} material={dark} />
    <group ref={hammerBall}>
      <mesh geometry={ball} material={slate} scale={[.82, .82, .82]} castShadow />
      <mesh geometry={cylinder} material={silver} position={[0, .89, 0]} scale={[.14, .28, .14]}/>
      {[-1, 1].map(side => <mesh key={side} geometry={box} material={dark}
        position={[side * .52, 0, 0]} scale={[.08, .6, .65]}/>)}
    </group>
  </group>;
}

function Crusher({ input }: { input: MachineryProps }) {
  const root = useRef<Group>(null), jaw = useRef<Group>(null);
  const upper = useRef<Group>(null), lower = useRef<Group>(null);
  const boom = useRef<Mesh>(null), stick = useRef<Mesh>(null);
  const barrel = useRef<Mesh>(null), rod = useRef<Mesh>(null);
  const secondBarrel = useRef<Mesh>(null), secondRod = useRef<Mesh>(null);
  const { advance, captureFrame } = useMachine(input, root);
  useFrame((_, dt) => {
    const snap = advance(dt);
    if (!snap || !root.current) return;
    root.current.visible = MachineVisualLifecycle.visible("crusher",
      snap.timeline, snap.armed, snap.safe);
    if (!root.current.visible) {
      captureFrame(snap, null, snap.safe ? "visual-not-rendered" : "rig-hidden");
      return;
    }
    root.current.position.set(snap.target[0], snap.groundY, snap.target[2]);
    root.current.rotation.y = snap.yaw; root.current.scale.setScalar(snap.scale);
    const pose = crusherPose(snap.timeline.phase, snap.target[1], snap.groundY, snap.scale);
    const shoulder: MachinePoint = [6.12, 2.2, 0];
    setBeam(boom.current, shoulder, pose.elbow, .33);
    setBeam(stick.current, pose.elbow, pose.wrist, .24);
    // Separate hydraulic bodies and extending chrome rods; all anchors share a real joint.
    const barrelEnd: MachinePoint = [5.27 + (pose.elbow[0] - 5.27) * .67,
      1.7 + (pose.elbow[1] - 1.7) * .67, .39];
    setBeam(barrel.current, [6.17, 1.7, .39], barrelEnd, .14);
    setBeam(rod.current, barrelEnd, [pose.elbow[0], pose.elbow[1], .39], .085);
    const stickAnchor: MachinePoint = [pose.elbow[0], pose.elbow[1] + .22, -.29];
    const rodBase: MachinePoint = [pose.elbow[0] + (pose.wrist[0] - pose.elbow[0]) * .53,
      pose.elbow[1] + .22 + (pose.wrist[1] - pose.elbow[1]) * .53, -.29];
    setBeam(secondBarrel.current, stickAnchor, rodBase, .105);
    setBeam(secondRod.current, rodBase, [pose.wrist[0], pose.wrist[1], -.29], .066);
    if (jaw.current) jaw.current.position.set(pose.x, pose.cutY, 0);
    if (upper.current) upper.current.rotation.z = -pose.jawGap;
    if (lower.current) lower.current.rotation.z = pose.jawGap;
    if (snap.pendingDiagnostic)
      captureFrame(snap, () => crusherContact(diagnosticContext(snap), pose));
  });
  return <group ref={root} dispose={null} name="m31-articulated-crusher" visible={false}>
    <Tracks x={6.3} length={3.55}/>
    <mesh geometry={cylinder} material={slate} position={[6.17, 2.05, 0]} scale={[.5, .2, .5]} />
    <mesh ref={boom} geometry={cylinder} material={yellow} castShadow />
    <mesh ref={stick} geometry={cylinder} material={yellowDark} castShadow />
    <mesh ref={barrel} geometry={cylinder} material={dark} />
    <mesh ref={rod} geometry={cylinder} material={silver} />
    <mesh ref={secondBarrel} geometry={cylinder} material={dark} />
    <mesh ref={secondRod} geometry={cylinder} material={silver} />
    <group ref={jaw}>
      <mesh geometry={box} material={slate} scale={[.66, .62, .82]} castShadow />
      <mesh geometry={cylinder} material={silver} rotation={[Math.PI/2, 0, 0]}
        position={[-.1,0,0]} scale={[.18,1.05,.18]} />
      <group ref={upper} position={[-.14, .23, 0]}>
        <mesh geometry={box} material={slate} position={[-.32, 0, 0]} scale={[.7,.17,.7]} castShadow />
        <mesh geometry={box} material={silver} position={[-.7,-.08,0]} scale={[.2,.29,.68]} />
      </group>
      <group ref={lower} position={[-.14, -.23, 0]}>
        <mesh geometry={box} material={slate} position={[-.32, 0, 0]} scale={[.7,.17,.7]} castShadow />
        <mesh geometry={box} material={silver} position={[-.7,.08,0]} scale={[.2,.29,.68]} />
      </group>
    </group>
  </group>;
}

function ToolVisual({ input }: { input: MachineryProps }) {
  const root = useRef<Group>(null), toolHead = useRef<Group>(null);
  const beam = useRef<Mesh>(null), flash = useRef<Group>(null);
  const { advance, captureFrame } = useMachine(input, root);
  useFrame((_, dt) => {
    const snap = advance(dt);
    if (!snap || !root.current) return;
    const phase = snap.timeline.phase;
    // Handheld tools have no tracked chassis: clearance failure for an
    // unrelated crusher footprint must not suppress their strike visuals.
    root.current.visible = MachineVisualLifecycle.visible(input.tool,
      snap.timeline, snap.armed);
    if (!root.current.visible) {
      captureFrame(snap, null, "visual-not-rendered");
      return;
    }
    const scale = machineScale(input.buildingHeight);
    root.current.position.set(...snap.target);
    root.current.rotation.y = snap.yaw;
    root.current.scale.setScalar(scale);
    if (toolHead.current) {
      if (input.tool === "hammer") toolHead.current.position.x = hammerTipDistance(phase);
      else if (input.tool === "dynamite") {
        // Remove red charge immediately on the authoritative impact. The flash
        // alone remains during the short recovery; no fracture is triggered here.
        toolHead.current.visible = MachineVisualLifecycle.chargeVisible(
          "dynamite", snap.timeline, snap.armed);
        toolHead.current.position.y = Math.max(0,
          (snap.groundY + .39 * scale - snap.target[1]) / scale);
      }
    }
    if (beam.current) {
      const reach = plasmaReach(phase);
      beam.current.visible = reach > 0;
      beam.current.position.set(5.7 - reach * 5.7 / 2, 0, 0);
      beam.current.scale.set(5.7 * reach, .052, .052);
    }
    if (flash.current) {
      flash.current.visible = phase.impacted && phase.recovery < .21;
      flash.current.scale.setScalar(1 + phase.recovery * 3);
    }
    if (snap.pendingDiagnostic) {
      if (input.tool === "dynamite" && !MachineVisualLifecycle.chargeVisible(
        "dynamite", snap.timeline, snap.armed, snap.safe)) {
        captureFrame(snap, null, "visual-not-rendered");
      } else {
        captureFrame(snap, () => smallToolContact(diagnosticContext(snap), phase));
      }
    }
  });
  return <group ref={root} dispose={null} name={`m31-${input.tool}`} visible={false}>
    {input.tool === "hammer" && <>
      <group position={[1.15, .23, 0]}>
        <mesh geometry={box} material={yellow} scale={[.92,.42,.57]} castShadow />
        <mesh geometry={cylinder} material={slate} rotation={[0,0,Math.PI/2]}
          position={[-.59,-.23,0]} scale={[.14,.85,.14]} />
      </group>
      <group ref={toolHead}>
        <mesh geometry={cylinder} material={silver} rotation={[0,0,Math.PI/2]}
          position={[.38,0,0]} scale={[.08,.76,.08]} />
        <mesh geometry={box} material={slate} position={[.12,0,0]}
          scale={[.24,.22,.23]}/>
      </group>
    </>}
    {input.tool === "dynamite" && <group ref={toolHead}>
      <mesh geometry={box} material={dark} position={[0,-.34,0]} scale={[.68,.1,.38]}/>
      {[-.17,0,.17].map(x => <mesh key={x} geometry={cylinder} material={red}
        position={[x,0,0]} scale={[.11,.64,.11]} castShadow />)}
      <mesh geometry={ball} material={yellow} position={[.04,.43,0]} scale={[.075,.075,.075]} />
    </group>}
    {input.tool === "plasma" && <>
      <mesh geometry={cylinder} material={slate} rotation={[0,0,Math.PI/2]}
        position={[5.8,0,0]} scale={[.28,1.5,.28]} />
      <mesh geometry={cylinder} material={yellowDark} rotation={[0,0,Math.PI/2]}
        position={[5.05,0,0]} scale={[.18,.5,.18]} />
      <mesh ref={beam} geometry={box} visible={false}>
        <meshBasicMaterial color="#7ae7f7" toneMapped={false} transparent opacity={.91} depthWrite={false}/>
      </mesh>
    </>}
    <group ref={flash} visible={false}>
      <mesh geometry={ball} scale={[.33,.33,.33]}>
        <meshBasicMaterial color="#ffca78" transparent opacity={.7} depthWrite={false}/>
      </mesh>
    </group>
  </group>;
}

/**
 * Visual-only R3F adapter. The authoritative damage timer and Rapier's existing
 * ground/debris colliders remain in BuildingAssembly; NOTHING here calls fracture APIs.
 * Switching tool unmounts old rig and removes its canvas event listener.
 */
export function M31MachineryActor(input: MachineryProps) {
  switch (input.tool) {
    case "wrecking-ball": return <Crane key={`${input.scene.id}:${input.resetToken}:${input.tool}`} input={input}/>;
    case "crusher": return <Crusher key={`${input.scene.id}:${input.resetToken}:${input.tool}`} input={input}/>;
    case "hammer": case "dynamite": case "plasma":
      return <ToolVisual key={`${input.scene.id}:${input.resetToken}:${input.tool}`} input={input}/>;
  }
}
