import { CivicLandscapeKit, CivicHeroAccents, CivicLighting, civicUsesCustomProp, CIVIC_CAPABILITIES } from "@/industrial/m3/environments/civic";
import { MetroDistrict, MetroHeroAccents, MetroLighting, METRO_CAPABILITIES, METRO_ART } from "@/industrial/m3/environments/metro";
import { isRuralV14Frame, ruralFarmhouseStructure, ruralFinish } from "@/industrial/m3/environments/rural";
import { SurvivingSelectionOutline } from "@/industrial/m3/m31g/SelectionOutline";
import { MachiyaBackgroundBuilding, MachiyaHeroAccents, MachiyaLighting, MachiyaStreetKit, createMachiyaStructure, machiyaFinish } from "@/industrial/m31/machiya";
import { RURAL, RuralLandscapeKit, RuralBackgroundBuilding, RuralHeroAccents, RuralLighting, ruralLegacyVisualIds } from "@/industrial/m3/environments/rural";
import { WorldHorizonKit } from "@/industrial/m3/environments/WorldHorizonKit";
import { AtmosphericSkyDome } from "@/industrial/m3/environments/AtmosphericSkyDome";
import { architecturalTexture } from "@/industrial/m3/assets/architecturalTextures";
import { computeContinuousAgentPose, computeCorridorRetreat } from "@/industrial/m3/agents/lifecycle";
import { resolvePedestrianDialogueEvent } from "@/industrial/m3/feedback/dustDialogue";
import { LiveIntegration } from "@/industrial/m3/LiveIntegration";
import {
  StructuralReliability,
  withHeroInteriors,
  CompoundClusterBody,
  buildCompoundClusterSpecs,
  evaluateSecondaryImpact,
  SimTickScheduler,
  type CompoundClusterSpec,
  type CompoundClusterSplitEvent,
  type CompoundSecondaryImpactEvent,
} from "@/industrial/m3/structure";
import type { EfficiencyTier } from "@/industrial/m3/m31g/qualityGovernor";
import { structuralConnectionId } from "@/industrial/m3/structure/engine";
import { connectedSections } from "@/industrial/m3/structure/stability";
import {
  classifyFailureOrigin,
  isCoherentFrameMember,
  orderProgressiveFailures,
  resolveCollapseDirection,
  type CollapseDirection,
} from "@/industrial/m3/structure/progressiveCollapse";
import { VehicleAssetModel } from "@/industrial/m3/assets";
import { M31MachineryActor, M31_IMPACT_EVENT, machineObstacles } from "@/industrial/m31/machines";
import type { MachineImpactDetail } from "@/industrial/m31/machines";
import { M3IndustrialCity, createM3DCompatibilityLayout, M3_PARCELS } from "@/industrial/m3/city";
import { useEnvironmentRuntime, EnvironmentAppearanceProvider,
useEnvironmentPartMaterial, EnvironmentLighting, EnvironmentGround, EnvironmentModels,
materialResistanceFactor, findDefaultTarget, type EnvironmentSession, type EnvironmentDefinition } from "@/industrial/m3/environments";
import type { EnvironmentLayout } from "@/lib/destruction";
import {
  RoadGeometryPreviewLayer,
  PreviewDiagnosticToolbar,
  ProceduralPreviewModal,
  RoadInspectionCamera,
  SplitCompareClipController,
  PreviewTelemetryCollector,
  type PreviewMode,
  type InspectionViewId,
  type LiveRenderTelemetry,
  type RoadComparisonStats,
  type ProposedRoadDiagnostics,
} from "@/industrial/m3/procedural";

import { PersistentFpsBadge } from "@/components/lab/PersistentFpsBadge";
import { LabCameraQuickControls } from "@/components/lab/LabCameraQuickControls";
import { LabGlassPanel, useLabContainerMetrics } from "@/components/lab/LabGlassPrimitives";
import { isLabTapBlocked } from "@/lib/labTouchGestures";
import { toolFragmentVelocity } from "@/industrial/m3/fracture/fragmentMotion";
import { findIsolatedClusters } from "@/industrial/m3/fracture/isolatedFragments";
import {
  Canvas,
  addAfterEffect,
  type ThreeEvent,
  useFrame,
  useThree,
} from "@react-three/fiber";
import {
  CuboidCollider,
  Physics,
  RigidBody,
  type RapierRigidBody,
} from "@react-three/rapier";
import {
  Activity,
  Bomb,
  ChevronDown,
  CircleDot,
  ClipboardList,
  Crosshair,
  Hammer,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Rotate3D,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  Component,
  memo,
  type ComponentType,
  type ErrorInfo,
  type MutableRefObject,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ACESFilmicToneMapping,
  Plane,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  OctahedronGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  MeshToonMaterial,
  NearestFilter,
  RGBAFormat,
  type Material,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  type InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  type OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  SphereGeometry,
  TetrahedronGeometry,
  Vector3,
} from "three";

import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { LayeredGlassAsset } from "@/components/glass/LayeredGlassAsset";
import {
  clipRoadSegmentsAtIntersections,
  computeRoadDashOffsets,
  envSurfaceTexture,
  industrialSurface,
  type EnvSurfaceTextureKind,
} from "@/components/lab/industrialTextures";
import {
  analyzePartContinuity,
  type ClusterContinuityInfo,
  type PartContinuityAnalysis,
  LocalFractureSystem,
  FracturePartMesh,
  StaticIntactFractureBatches,
  FractureDebrisLayer,
  isFractureEligiblePart,
  isIndustrialFractureEligiblePart,
  selectStrikeCandidates,
  tapDragLimit,
  toFracturePart,
} from "@/industrial/m3/fracture";
import { assessDemolitionProgress, type DemolitionProgress } from "@/lib/destructionProgress";
import { IndustrialDistrictFacade } from "@/components/lab/IndustrialDistrictFacade";
import {
  IndustrialGraphicsStudio, DEFAULT_GRAPHICS,
  type IndustrialGraphicsSettings,
} from "@/components/lab/IndustrialGraphicsStudio";
import { IndustrialEffects } from "@/components/lab/IndustrialEffects";
import { AgentsLayer } from "@/industrial/m3/agents";
import { lostBearingConnections } from "@/industrial/m3/structure/survivingBearing";
import { LiveCameraClearance } from "@/industrial/m3/camera/LiveCameraClearance";
import { IndustrialImpactFX } from "@/components/lab/IndustrialImpactFX";
import {
  createIndustrialHeroArt,
  INDUSTRIAL_ART_COLORS,
  type IndustrialArtColor,
  type IndustrialArtDetail,
} from "@/lib/industrialHeroArt";
import { ContractCard } from "@/components/lab/ContractCard";
import { WeatherLayer, weatherSettings } from "@/components/lab/WeatherLayer";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { ownerAssets } from "@/content/ownerAssets";
import { DESTRUCTION_USE_TOOL_EVENT } from "@/lib/events";
import {
  CinematicCameraController, CAMERA_PRESETS,
  cameraSceneFromExistingWorld, sendCameraCommand,
  type CameraCommand, type CameraPresetId,
} from "@/industrial/m3/camera";
import {
  blockedAhead,
  clearRigYaw,
  RIG_FOOTPRINTS,
  createBuilding,
  createEnvironment,
  scenePresets,
  steerAroundDebris,
  toolLabels,
  type BuildingPartSpec,
  type DebrisHazard,
  type EnvironmentProp,
  type EnvironmentSurface,
  type ScenePreset,
  type ToolId,
  type Vec3,
} from "@/lib/destruction";
import {
  assessContract,
  contractAvailability,
  contracts,
  dormantHazardBlast,
  siteFeatures,
  toolBlockReason,
  toolEnergy,
  type DebrisSnapshot,
  type FailedRecord,
  type ToolUse,
  type Weather,
} from "@/lib/contracts";
import {
  applyAttempt,
  isLocked,
  loadReputation,
  saveReputation,
  type ReputationState,
} from "@/lib/reputation";
import {
  analyzeStructuralSupport,
  analyzeCriticalBaseFailure,
  analyzeDependentFailures,
  collapseWaves,
} from "@/lib/structuralSupport";

type TargetSelection = {
  point: Vec3;
  partId: string;
  label: string;
};

// A blast that is not a player tool use; ids order after the pulse that
// caused it.
type Blast = { id: number; point: Vec3 };

type FractureRecord = {
  tool: ToolId;
  point: Vec3;
  direction: Vec3;
  impactId: number;
  structural?: boolean;
  gravityFirst?: boolean;
  inheritedLinearVelocity?: Vec3;
  inheritedAngularVelocity?: Vec3;
};

type DebrisHazardRegistry = MutableRefObject<Map<string, DebrisHazard>>;
// Where each moving actor stands, so followers on its route queue behind it
// and traffic yields to people.
type MoverRegistry = MutableRefObject<
  Map<string, DebrisHazard & { route: string; kind: EnvironmentProp["kind"] }>
>;

type MeshSlot = "building" | "environment";

type ImportedMeshFile = {
  name: string;
  url: string;
};

type ImportedMesh = {
  name: string;
  slot: MeshSlot;
  files: ImportedMeshFile[];
};

function configuredMesh(slot: MeshSlot): ImportedMesh | null {
  const configured = ownerAssets.meshes[slot];
  if (!configured || configured.files.length === 0) return null;
  return {
    name: configured.name,
    slot,
    files: configured.files.map((url) => ({
      name: url.split("/").pop() ?? `${slot}.glb`,
      url,
    })),
  };
}

const WORLD_EXTENT = 520;
const CAMERA_NEAR_CLIP = 3.5;
const MAX_IMPACT_FRAGMENTS = 5;
const CRUMBLE_BUDGET = 110; // M2.7 physics budget for settled visual rubble
const MAX_STRUCTURAL_BODIES: Record<IndustrialGraphicsSettings["debrisDetail"], number> = {
  low: 14,
  medium: 24,
  high: 34,
};

function syncDebrisHazard(
  registry: DebrisHazardRegistry,
  id: string,
  position: { x: number; y: number; z: number },
  scale: Vec3,
) {
  const largestDimension = Math.max(scale[0], scale[1], scale[2]);
  const groundReach = largestDimension * 0.6 + 0.9;
  if (position.y > groundReach) {
    registry.current.delete(id);
    return;
  }

  const projectedSize = Math.max(scale[0], scale[2], scale[1] * 0.45);
  registry.current.set(id, {
    id,
    x: position.x,
    z: position.z,
    radius: MathUtils.clamp(projectedSize * 0.55 + 0.18, 0.34, 3.2),
  });
}

type DestructionErrorBoundaryProps = {
  children: ReactNode;
  onError?: () => void;
};

type DestructionErrorBoundaryState = {
  failed: boolean;
};

const BUILDING_X = 3.2;

const impactDelays: Record<ToolId, number> = {
  hammer: 160,
  "wrecking-ball": 420,
  dynamite: 260,
  crusher: 720,
  plasma: 190,
};

const impactRadii: Record<ToolId, number> = {
  hammer: 1.35,
  "wrecking-ball": 2.25,
  dynamite: 2.75,
  crusher: 2.4,
  plasma: 1.15,
};
const toolStress: Record<ToolId, number> = {
  hammer: 1.35,
  "wrecking-ball": 1.55,
  dynamite: 2.05,
  crusher: 2.55,
  plasma: 1.5,
};

const partStrength: Record<BuildingPartSpec["kind"], number> = {
  foundation: 6,
  wall: 1,
  window: 0.42,
  door: 0.82,
  column: 2.35,
  beam: 2.25,
  roof: 1.05,
  slab: 3.1,
  detail: 0.55,
};

const materialStrength: Record<BuildingPartSpec["material"], number> = {
  wood: 0.78,
  brick: 1.1,
  concrete: 1.5,
  glass: 0.45,
  steel: 1.85,
  stone: 1.4,
  tile: 0.7,
};

const impactPartLimits: Record<ToolId, number> = {
  hammer: 2,
  "wrecking-ball": 5,
  dynamite: 12,
  crusher: 6,
  plasma: 3,
};

const toolIcons: Record<ToolId, ComponentType<{ size?: number }>> = {
  hammer: Hammer,
  "wrecking-ball": CircleDot,
  dynamite: Bomb,
  crusher: Minimize2,
  plasma: Zap,
};

function usesSharedDemolitionFeedback(sceneId: ScenePreset["id"]): boolean {
  return sceneId === "industrial" || sceneId === "homestead" || sceneId === "village" ||
    (sceneId === "civic" && CIVIC_CAPABILITIES.materialDust) ||
    (sceneId === "metro" && METRO_CAPABILITIES.gravityStructuralPipeline);
}

const defaultTargetPoints: Record<ScenePreset["id"], Vec3> = {
  homestead: [4.45, 2.55, 2.32],
  village: [4.2875, 2.0, 3.475],
  industrial: [5.55, 3.05, 3.12],
  civic: [4.65, 3.35, 2.78],
  metro: [5.05, 6.3, 2.08],
};

class DestructionErrorBoundary extends Component<
  DestructionErrorBoundaryProps,
  DestructionErrorBoundaryState
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Destruction scene failed to render", error, info);
    this.props.onError?.();
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="lab-fallback">
          The interactive scene could not start on this device. The portfolio
          content below remains available.
        </div>
      );
    }
    return this.props.children;
  }
}

function nearestPartTarget(
  scene: ScenePreset, partsOverride?: readonly BuildingPartSpec[], pointOverride?: Vec3,
): TargetSelection {
  const point = pointOverride ?? defaultTargetPoints[scene.id];
  const parts = partsOverride ?? createBuilding(scene);
  const nearest = parts.reduce((best, part) => {
    const bestDistance = distanceToPart(point, best);
    return distanceToPart(point, part) < bestDistance ? part : best;
  }, parts[0]);

  return {
    point,
    partId: nearest.id,
    label: `${nearest.kind} - level ${nearest.level + 1}`,
  };
}

function distanceToPart(point: Vec3, part: BuildingPartSpec) {
  const dx = Math.max(
    Math.abs(point[0] - part.position[0]) - part.scale[0] / 2,
    0,
  );
  const dy = Math.max(
    Math.abs(point[1] - part.position[1]) - part.scale[1] / 2,
    0,
  );
  const dz = Math.max(
    Math.abs(point[2] - part.position[2]) - part.scale[2] / 2,
    0,
  );
  return Math.hypot(dx, dy, dz);
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isSoftwareWebGL = (): boolean => {
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const name = String(gl.getParameter(param) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(name);
  } catch {
    return false;
  }
};

// The resolved subtree reports pixels after R3F's renderer, never onCreated.
function SceneFirstFrame({ onFrame }: { onFrame?: () => void }) {
  const { gl } = useThree();
  useEffect(() => {
    if (!onFrame) return;
    const before = gl.info.render.frame;
    let delivered = false;
    return addAfterEffect(() => {
      if (!delivered && gl.info.render.frame > before) {
        delivered = true;
        onFrame();
      }
    });
  }, [gl, onFrame]);
  return null;
}

function CaptureCamera({ frame }: { frame: number }) {
  useFrame(({ camera, gl, scene }) => {
    const angle = (frame / 300) * Math.PI * 2;
    // A settled, periodic orbit: both pose and velocity close at frame 300.
    camera.position.set(
      BUILDING_X + 13 + Math.sin(angle) * 4,
      15 + Math.cos(angle) * 0.7,
      38 + Math.cos(angle) * 2,
    );
    camera.lookAt(BUILDING_X, 3.2, 0);
    const ortho = camera as OrthographicCamera;
    ortho.zoom = 30;
    ortho.updateProjectionMatrix();
    gl.render(scene, camera);
    gl.domElement.dataset.captureFrame = String(frame);
    gl.domElement.dataset.capturePose = JSON.stringify([
      ...camera.position.toArray(),
      ortho.zoom,
    ]);
  }, 1);
  return null;
}

function SceneTelemetry({ onFps }: { onFps: (fps: number) => void }) {
  const sample = useRef({ frames: 0, startedAt: performance.now() });

  useFrame(() => {
    sample.current.frames += 1;
    const now = performance.now();
    const elapsed = now - sample.current.startedAt;
    if (elapsed < 600) return;
    onFps(Math.round((sample.current.frames * 1000) / elapsed));
    sample.current = { frames: 0, startedAt: now };
  });

  return null;
}

// Shared GPU geometry for the intact hero. Each structural element still has
// its own selectable transform, but geometry buffers are not duplicated.
const heroBoxGeometry = new BoxGeometry(1, 1, 1);
const heroCylinderGeometry = new CylinderGeometry(0.5, 0.5, 1, 14);
const heroSphereGeometry = new SphereGeometry(0.5, 14, 10);
const fragmentCylinderGeometry = new CylinderGeometry(0.5, 0.5, 1, 7);
const fragmentSphereGeometry = new SphereGeometry(0.5, 7, 5);
const fragmentChipGeometry = new TetrahedronGeometry(0.72, 0);

function PartGeometry({
  part,
  fragment = false,
}: {
  part: BuildingPartSpec;
  fragment?: boolean;
}) {
  if (fragment && part.shape !== "glass" && part.shape !== "cylinder") {
    return <primitive object={fragmentChipGeometry} attach="geometry" />;
  }
  if (part.shape === "cylinder") {
    return <primitive
      object={fragment ? fragmentCylinderGeometry : heroCylinderGeometry}
      attach="geometry"
    />;
  }
  if (part.shape === "sphere") {
    return <primitive
      object={fragment ? fragmentSphereGeometry : heroSphereGeometry}
      attach="geometry"
    />;
  }
  if (part.shape === "pediment") return <PedimentGeometry />;
  return <primitive object={heroBoxGeometry} attach="geometry" />;
}

function PedimentGeometry() {
  const geometry = useMemo(() => {
    const vertices = new Float32Array([
      -0.5, -0.5, 0.5, 0, 0.5, 0.5, 0.5, -0.5, 0.5, -0.5, -0.5, -0.5, 0, 0.5,
      -0.5, 0.5, -0.5, -0.5,
    ]);
    const result = new BufferGeometry();
    result.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    result.setIndex([
      0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 2, 0, 3, 2, 3, 5,
    ]);
    result.computeVertexNormals();
    return result;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

function PartMaterial({
  part,
  fragment = false,
  scarred = false,
}: {
  part: BuildingPartSpec;
  fragment?: boolean;
  scarred?: boolean;
}) {
  const environmentMaterial = useEnvironmentPartMaterial(part, fragment, scarred);
  if (environmentMaterial) return environmentMaterial;
  if (part.shape === "glass") {
    // The industrial glazing is opaque, blue-gray and physically inexpensive.
    // A transparent layer on every pane causes expensive overdraw on the hero.
    if (part.id.startsWith("industrial-") && !fragment) {
      return <meshStandardMaterial color={part.color} metalness={0.12} roughness={0.34} />;
    }
    return (
      <meshPhysicalMaterial
        color={part.color}
        metalness={0.08}
        opacity={fragment ? 0.72 : 0.54}
        roughness={0.15}
        transparent
      />
    );
  }
  const metalness = part.material === "steel" ? 0.58 : 0.03;
  const visibleColor = scarred
    ? new Color(part.color).multiplyScalar(0.79)
    : part.color;
  const roughness: Record<BuildingPartSpec["material"], number> = {
    wood: 0.88,
    brick: 0.94,
    concrete: 0.9,
    glass: 0.16,
    steel: 0.42,
    stone: 0.86,
    tile: 0.78,
  };
  return (
    <meshStandardMaterial
      color={visibleColor}
      map={part.id.startsWith("industrial-")
        ? industrialSurface(
            part.material === "brick" ? "brick" :
            part.material === "steel" ? "metal" : "concrete"
          )
        : null}
      metalness={metalness}
      roughness={roughness[part.material]}
      polygonOffset={["detail", "wall", "beam", "column"].includes(part.kind)}
      polygonOffsetFactor={part.kind === "detail" ? -1.5 :
        part.kind === "column" || part.kind === "beam" ? -0.9 : 1}
      polygonOffsetUnits={part.kind === "wall" ? 1 : -1}
    />
  );
}

type FragmentSpec = {
  id: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  irregular: boolean;
  color: string;
};

function numberHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return () => {
    hash += 0x6d2b79f5;
    let mixed = hash;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Collision proxies are slightly smaller than the visible masonry. Exact-sized
// cuboids used to wedge against the intact neighbouring walls and window
// reveals, which made unsupported pieces appear to hover or twitch in place.
// The visible meshes keep their full dimensions.
function debrisColliderHalfExtents(scale: Vec3, shrink = 0.90): Vec3 {
  return [
    Math.max(0.045, scale[0] * 0.5 * shrink),
    Math.max(0.045, scale[1] * 0.5 * shrink),
    Math.max(0.045, scale[2] * 0.5 * shrink),
  ];
}

// Pieces a large fallen part breaks into when it lands, by face area.
function crumbleCount(part: BuildingPartSpec) {
  const [first, second] = [...part.scale].sort((a, b) => b - a);
  return MathUtils.clamp(Math.round((first * second) / 1.2), 3, 8);
}

function createFragments(
  part: BuildingPartSpec,
  count = Math.max(
    Math.min(
      MAX_IMPACT_FRAGMENTS,
      Math.max(
        part.kind === "window" || part.kind === "detail" ? 2 : 3,
        part.fragmentCount,
      ),
    ),
    // Big panels break by area, so a hit slab isn't four slabs.
    Math.max(...part.scale) > 1.2 ? crumbleCount(part) : 0,
  ),
  maxPieceExtent = Infinity,
): FragmentSpec[] {
  const random = numberHash(part.id);
  // Split across the two largest axes and keep the thinnest whole, so a slab
  // breaks into tiles, not full-width strips.
  const [across, down, thin] = [0, 1, 2].sort(
    (a, b) => part.scale[b] - part.scale[a],
  );
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const rotation = new Euler(...part.rotation);

  return Array.from({ length: count }, (_, index): FragmentSpec => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const offset = [0, 0, 0];
    offset[across] =
      ((column + 0.5) / columns - 0.5) * part.scale[across] +
      (random() - 0.5) * part.scale[across] * 0.09;
    offset[down] =
      ((row + 0.5) / rows - 0.5) * part.scale[down] +
      (random() - 0.5) * part.scale[down] * 0.08;
    offset[thin] = (random() - 0.5) * part.scale[thin] * 0.42;
    const local = new Vector3(...offset).applyEuler(rotation);
    const tint = new Color(part.color).offsetHSL(
      (random() - 0.5) * 0.025,
      (random() - 0.5) * 0.04,
      (random() - 0.5) * 0.18,
    );

    return {
      id: `${part.id}-fragment-${index}`,
      position: [
        part.position[0] + local.x,
        part.position[1] + local.y,
        part.position[2] + local.z,
      ],
      rotation: [
        part.rotation[0] + (random() - 0.5) * 0.26,
        part.rotation[1] + (random() - 0.5) * 0.26,
        part.rotation[2] + (random() - 0.5) * 0.26,
      ],
      scale: (() => {
        const size: Vec3 = [0, 0, 0];
        size[across] =
          Math.max(part.scale[across] / columns, 0.16) *
          (0.72 + random() * 0.2);
        size[down] =
          Math.max(part.scale[down] / rows, 0.16) * (0.7 + random() * 0.22);
        size[thin] =
          Math.max(part.scale[thin], 0.12) *
          (part.material === "glass" ? 0.3 : 0.48 + random() * 0.32);
        // A fallen 8 m floor must not turn into three billboard-sized
        // slabs. Keep the physics count bounded while limiting each visible
        // fragment's extent. Lost volume reads as small dust/chippings.
        if (Number.isFinite(maxPieceExtent)) {
          size[across] = Math.min(size[across], maxPieceExtent);
          size[down] = Math.min(size[down], maxPieceExtent);
          size[thin] = Math.min(size[thin], maxPieceExtent * 0.68);
        }
        return size;
      })(),
      irregular:
        part.material === "concrete" ||
        part.material === "stone" ||
        part.material === "tile" ||
        part.material === "glass" ||
        index % 4 === 0,
      color: `#${tint.getHexString()}`,
    };
  }).map((fragment, index) => {
    if (part.material !== "wood") return fragment;
    const horizontal = index % 2 === 0;
    return {
      ...fragment,
      scale: [
        fragment.scale[0] * (horizontal ? 1.55 : 0.52),
        fragment.scale[1] * (horizontal ? 0.44 : 1.35),
        Math.max(0.09, fragment.scale[2] * 0.62),
      ] as Vec3,
      irregular: index % 5 === 0,
    };
  });
}

function fragmentImpulse(
  fragment: FragmentSpec,
  record: FractureRecord,
  index: number,
) {
  const offset = new Vector3(
    fragment.position[0] - record.point[0],
    fragment.position[1] - record.point[1],
    fragment.position[2] - record.point[2],
  );
  if (offset.lengthSq() < 0.02) offset.set(index % 2 ? 0.4 : -0.4, 0.25, 0.2);
  const distance = offset.length();
  offset.normalize();

  const direction = new Vector3(...record.direction).normalize();
  const volume = Math.max(
    0.02,
    fragment.scale[0] * fragment.scale[1] * fragment.scale[2],
  );
  const massFactor = MathUtils.clamp(Math.cbrt(volume), 0.58, 2.4);
  const falloff = MathUtils.clamp(
    1 - distance / Math.max(0.8, impactRadii[record.tool] * 1.4),
    0.18,
    1,
  );

  if (record.structural) {
    return new Vector3(offset.x * 0.08, -0.16, offset.z * 0.08).divideScalar(
      massFactor,
    );
  }

  switch (record.tool) {
    case "hammer":
      return direction
        .multiplyScalar(1.05 * falloff)
        .add(new Vector3(offset.x * 0.2, 0.12, offset.z * 0.2))
        .divideScalar(massFactor);
    case "wrecking-ball":
      return direction
        .multiplyScalar(2.15 * falloff)
        .add(new Vector3(offset.x * 0.28, 0.28, offset.z * 0.28))
        .divideScalar(massFactor);
    case "dynamite":
      return offset
        .multiplyScalar(3.1 * falloff)
        .add(new Vector3(0, 0.85 * falloff, 0))
        .divideScalar(massFactor);
    case "crusher":
      return direction
        .multiplyScalar(0.9 * falloff)
        .add(new Vector3(-offset.x * 0.14, -0.42, -offset.z * 0.14))
        .divideScalar(massFactor);
    case "plasma":
      return direction
        .multiplyScalar(0.52 * falloff)
        .add(new Vector3(offset.x * 0.12, 0.04, offset.z * 0.12))
        .divideScalar(massFactor);
  }
}

function JaggedShardGeometry({ seed }: { seed: string }) {
  const geometry = useMemo(() => {
    const random = numberHash(seed);
    const jitter = () => (random() - 0.5) * 0.2;
    const vertices = new Float32Array([
      -0.55 + jitter(),
      -0.5 + jitter(),
      -0.5,
      0.5 + jitter(),
      -0.4 + jitter(),
      -0.46,
      -0.24 + jitter(),
      0.52 + jitter(),
      -0.5,
      -0.46 + jitter(),
      -0.46 + jitter(),
      0.5,
      0.43 + jitter(),
      -0.5 + jitter(),
      0.48,
      -0.05 + jitter(),
      0.48 + jitter(),
      0.5,
    ]);
    const result = new BufferGeometry();
    result.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    result.setIndex([
      0, 1, 2, 3, 5, 4, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 2, 3, 0,
    ]);
    result.computeVertexNormals();
    return result;
  }, [seed]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}


/**
 * V4 M2.10: a shared procedural fracture kit. The M2.9 high-detail geometry
 * distorted each box corner by only 0.075, so even on Ultra it read as a cube.
 * These reusable pieces have genuinely different silhouettes and damaged
 * corners, without extra rigid bodies or per-fragment geometry allocations.
 */
const fractureGeometryPool = new Map<string, BufferGeometry>();

function getFractureGeometry(seed: string, detail: "low" | "medium" | "high") {
  const hash = numberHash(seed);
  const choice = Math.floor(hash() * (detail === "high" ? 24 : 12));
  const key = `${detail}:${choice}`;
  const existing = fractureGeometryPool.get(key);
  if (existing) return existing;
  const random = numberHash(`fracture-kit-${key}`);
  const style = choice % (detail === "high" ? 4 : 3);
  const geom: BufferGeometry =
    style === 0 ? new DodecahedronGeometry(0.78, 0) :
    style === 1 ? new OctahedronGeometry(0.72, 0) :
    style === 2 ? new BoxGeometry(1, 1, 1, 2, 2, 2) :
      new TetrahedronGeometry(0.83, 0);

  const pos = geom.getAttribute("position");
  // Duplicate vertices on the same geometric corner receive identical
  // displacement; the pieces stay watertight despite split face normals.
  const offsets = new Map<string, [number, number, number]>();
  const warp = [0.12 + random() * 0.15, 0.10 + random() * 0.18,
    0.14 + random() * 0.12];
  const taper = (random() - 0.5) * 0.35;
  for (let index = 0; index < pos.count; index++) {
    const x = pos.getX(index), y = pos.getY(index), z = pos.getZ(index);
    const id = [x, y, z].map(n => n.toFixed(4)).join(",");
    let offset = offsets.get(id);
    if (!offset) {
      offset = [
        (random() - 0.5) * warp[0] * 2,
        (random() - 0.5) * warp[1] * 2,
        (random() - 0.5) * warp[2] * 2,
      ];
      offsets.set(id, offset);
    }
    // Large asymmetric bevel/taper, so even the brick-derived variant has
    // fractured, nonparallel corners and an irregular external silhouette.
    pos.setXYZ(index,
      x * (0.84 + y * taper) + offset[0],
      y * (0.88 + 0.10 * x) + offset[1],
      z * (0.83 - x * taper) + offset[2]
    );
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  // Shared per-face tones give each broken surface a darker, freshly
  // fractured mineral core rather than identical paint on all faces.
  const normal = geom.getAttribute("normal");
  const faceTint: number[] = [];
  for (let i=0; i<pos.count; i++) {
    const side = Math.abs(normal.getY(i));
    const shade = MathUtils.clamp(
      0.66 + random() * 0.27 + (side > 0.65 ? 0.08 : 0),
      0.64, 1.05,
    );
    faceTint.push(shade * 1.05, shade * 0.99, shade * 0.91);
  }
  geom.setAttribute("color",new Float32BufferAttribute(faceTint,3));
  fractureGeometryPool.set(key, geom);
  return geom;
}

function FragmentGeometry({
  fragment,
  part,
  detail,
}: {
  fragment: FragmentSpec;
  part: BuildingPartSpec;
  detail: IndustrialGraphicsSettings["debrisDetail"];
}) {
  if (detail !== "low" && part.material !== "glass") {
    // Shared pool: same draw-call count, no one-off geometry for each shard.
    return <primitive object={getFractureGeometry(fragment.id, detail)} attach="geometry" />;
  }
  if (fragment.irregular) {
    return <JaggedShardGeometry seed={fragment.id} />;
  }
  return <boxGeometry args={[1, 0.78, 0.88]} />;
}

/** Sparse fracture scar along the surviving face nearest failed masonry.
 * This is cosmetic damage and does not create a new collider. */
/** A damaged wall panel keeps the same conservative cuboid collider,
 * but has a visibly chipped silhouette after an adjacent panel fails. */
function ScarredWallGeometry({ seed }: { seed: string }) {
  const geometry = useMemo(() => {
    const random = numberHash(`wall-edge:${seed}`);
    const mesh = new BoxGeometry(1, 1, 1, 2, 2, 1);
    const position = mesh.getAttribute("position");
    const chip = 0.13 + random() * 0.08;
    const side = random() > .5 ? 1 : -1;
    for(let i=0; i<position.count; i++){
      let x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      if(x*side > .33 && y > .28){
        x -= side*chip;
        y -= chip*.72;
      }
      if(x*side < -.33 && y < -.28){
        x += side*chip*.32;
        y += chip*.45;
      }
      position.setXYZ(i,x,y,z);
    }
    mesh.computeVertexNormals();
    return mesh;
  },[seed]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

function MasonryDamagePatch({ seed }: { seed: string }) {
  const geometry = useMemo(() => {
    const rand = numberHash(`masonry-scar:${seed}`);
    const profile: Array<[number,number]> = [
      [-.48,-.48],[.05,-.50],[.39,-.35],[.27,-.17],
      [.46,-.02],[.16,.15],[.32,.34],[-.14,.46],[-.46,.23]
    ];
    const vertices: number[] = [];
    const pivot: [number,number] = [-.08,-.02];
    for(let i=0;i<profile.length;i++){
      const a=profile[i],b=profile[(i+1)%profile.length];
      vertices.push(pivot[0],pivot[1],0,
        a[0]+(rand()-.5)*.07,a[1]+(rand()-.5)*.07,0,
        b[0]+(rand()-.5)*.07,b[1]+(rand()-.5)*.07,0);
    }
    const mesh=new BufferGeometry();
    mesh.setAttribute("position",new Float32BufferAttribute(vertices,3));
    mesh.computeVertexNormals();
    return mesh;
  },[seed]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return (
    <mesh
      position={[0.28,-0.18,0.508]}
      scale={[0.73,0.75,1]}
      raycast={()=>{}}
      renderOrder={2}
    >
      <primitive object={geometry} attach="geometry" />
      <meshBasicMaterial color="#48322a" transparent opacity={0.56}
        polygonOffset polygonOffsetFactor={-2} depthWrite={false}
        side={DoubleSide} />
    </mesh>
  );
}

function FragmentCluster({
  part,
  record,
  debrisHazards,
  count,
  detail = "medium",
}: {
  part: BuildingPartSpec;
  record: FractureRecord;
  debrisHazards: DebrisHazardRegistry;
  count?: number;
  detail?: IndustrialGraphicsSettings["debrisDetail"];
}) {
  const fragments = useMemo(
    () => createFragments(
      part, count,
      record.structural
        ? (detail === "high" ? 1.45 : detail === "medium" ? 1.85 : 2.35)
        : (detail === "high" ? 1.9 : Infinity),
    ),
    [count, detail, part, record.structural],
  );
  const bodies = useRef<Array<RapierRigidBody | null>>([]);
  const hazardFrame = useRef(0);

  useFrame(() => {
    hazardFrame.current = (hazardFrame.current + 1) % 4;
    if (hazardFrame.current !== 0) return;
    fragments.forEach((fragment, index) => {
      const body = bodies.current[index];
      if (!body) {
        debrisHazards.current.delete(fragment.id);
        return;
      }
      syncDebrisHazard(
        debrisHazards,
        fragment.id,
        body.translation(),
        fragment.scale,
      );
    });
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      bodies.current.forEach((body, index) => {
        if (!body) return;
        if (record.gravityFirst) {
          const fragment = fragments[index];
          const radial: Vec3 = [
            fragment.position[0] - record.point[0],
            fragment.position[1] - record.point[1],
            fragment.position[2] - record.point[2],
          ];
          const size = Math.max(...fragment.scale);
          const velocity = toolFragmentVelocity(
            record.tool === "dynamite" ? radial : record.direction,
            size, part.material,
            record.structural ? "gravity" : record.tool === "dynamite" ? "blast" : "impact",
            record.tool,
          );
          body.setLinvel({ x: velocity[0], y: velocity[1], z: velocity[2] }, true);
          return;
        }
        const impulse = fragmentImpulse(fragments[index], record, index);
        body.applyImpulse(impulse, true);
        body.applyTorqueImpulse(
          {
            x: (index % 2 ? 1 : -1) * (record.structural ? 0.04 : 0.18),
            y: record.structural ? 0.03 : 0.11 + index * 0.012,
            z: ((index % 3) - 1) * (record.structural ? 0.05 : 0.2),
          },
          true,
        );
        const velocity = body.linvel();
        const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
        const maxSpeed = record.structural
          ? 1.1
          : record.tool === "dynamite"
            ? 3.2
            : record.tool === "wrecking-ball"
              ? 2.55
              : record.tool === "hammer"
                ? 1.45
                : 1.15;
        if (speed > maxSpeed) {
          const scale = maxSpeed / speed;
          body.setLinvel(
            {
              x: velocity.x * scale,
              y: velocity.y * scale,
              z: velocity.z * scale,
            },
            true,
          );
        }
        const angular = body.angvel();
        const angularSpeed = Math.hypot(angular.x, angular.y, angular.z);
        const maxAngularSpeed = record.structural ? 1.2 : 3.6;
        if (angularSpeed > maxAngularSpeed) {
          const scale = maxAngularSpeed / angularSpeed;
          body.setAngvel(
            {
              x: angular.x * scale,
              y: angular.y * scale,
              z: angular.z * scale,
            },
            true,
          );
        }
      });
    }, 20);
    return () => window.clearTimeout(timer);
  }, [fragments, record, part.material]);

  useEffect(
    () => () => {
      fragments.forEach((fragment) => {
        debrisHazards.current.delete(fragment.id);
      });
    },
    [debrisHazards, fragments],
  );

  return fragments.map((fragment, index) => {
    return (
      <RigidBody
        key={fragment.id}
        ref={(body) => {
          bodies.current[index] = body;
        }}
        colliders={false}
        position={fragment.position}
        rotation={fragment.rotation}
        restitution={0.04}
        friction={0.72}
        linearDamping={0.32}
        angularDamping={0.48}
        gravityScale={1.12}
        canSleep
      >
        <CuboidCollider
          args={debrisColliderHalfExtents(fragment.scale, 0.88)}
          friction={0.72}
          restitution={0.03}
        />
        <mesh scale={fragment.scale} raycast={() => {}}>
          <FragmentGeometry fragment={fragment} part={part} detail={detail} />
          <meshStandardMaterial
            color={fragment.color}
            map={detail === "low" || part.material === "glass" ? null :
              industrialSurface(part.material === "brick" ? "brick" :
                part.material === "steel" ? "metal" : "concrete")}
            metalness={part.material === "steel" ? 0.46 : 0.02}
            roughness={part.material === "glass" ? 0.2 : 0.92}
            transparent={part.material === "glass"}
            opacity={part.material === "glass" ? 0.72 : 1}
            flatShading
            vertexColors={detail !== "low" && part.material !== "glass"}
          />
        </mesh>
      </RigidBody>
    );
  });
}

const StructuralDebris = memo(function StructuralDebris({
  part,
  record,
  debrisHazards,
  detail = "medium",
  onBodyActiveChange,
}: {
  part: BuildingPartSpec;
  record: FractureRecord;
  debrisHazards: DebrisHazardRegistry;
  detail?: IndustrialGraphicsSettings["debrisDetail"];
  onBodyActiveChange?: (active: boolean) => void;
}) {
  const body = useRef<RapierRigidBody>(null);
  const hazardFrame = useRef(0);
  const hazardId = `structural-${part.id}`;
  // Where the part lay when it struck something or came to rest after a real
  // fall; it then breaks into rubble there instead of staying one slab.
  const [landed, setLanded] = useState<{
    part: BuildingPartSpec;
    pieces: number;
  } | null>(null);
  const lastSpeed = useRef(0);
  const countedActive = useRef(false);
  const onBodyActiveChangeRef = useRef(onBodyActiveChange);
  onBodyActiveChangeRef.current = onBodyActiveChange;
  // One bounded rescue nudge for unsupported sections caught on a narrow
  // adjoining collider. Never continuously force sleeping rubble to move.
  const stall = useRef({ seconds: 0, nudges: 0, lastY: part.position[1] });
  const breaks =
    part.material !== "steel" &&
    part.material !== "glass" &&
    Math.max(...part.scale) > 1.2;

  useEffect(() => {
    if (!landed && !countedActive.current) {
      countedActive.current = true;
      onBodyActiveChangeRef.current?.(true);
    } else if (landed && countedActive.current) {
      countedActive.current = false;
      onBodyActiveChangeRef.current?.(false);
    }
  }, [landed]);

  useFrame((_, delta) => {
    hazardFrame.current = (hazardFrame.current + 1) % 4;
    const current = body.current;
    if (hazardFrame.current !== 0 || !current || landed) return;
    const at = current.translation();
    syncDebrisHazard(debrisHazards, hazardId, at, part.scale);

    const velocity = current.linvel();
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    const impact = lastSpeed.current - speed > 0.8;
    lastSpeed.current = speed;

    // These pieces have *already* failed the structural-support traversal.
    // If one remains almost motionless well above the street, it can be
    // wedged in the original tightly packed façade. Gently loosen it once.
    // This is not a scripted collapse and cannot run on ordinary resting
    // ground rubble; Rapier determines all subsequent collision and motion.
    const clearance = at.y - part.scale[1] * 0.5;
    const stuckAboveGround = clearance > 1.0 && speed < 0.10
      && Math.abs(at.y - stall.current.lastY) < 0.025;
    stall.current.seconds = stuckAboveGround
      ? stall.current.seconds + Math.min(delta * 4, 0.16)
      : 0;
    stall.current.lastY = at.y;
    if (!record.gravityFirst && stall.current.seconds > 1.15 && stall.current.nudges < 1) {
      stall.current.nudges += 1;
      stall.current.seconds = 0;
      current.wakeUp();
      const side = part.level % 2 ? 1 : -1;
      current.applyImpulse({
        x: side * 0.13,
        y: -0.19,
        z: (part.level % 3 - 1) * 0.13,
      }, true);
    }
    // A structurally unsupported section wedged on surviving trim may never
    // record a ground impact. If a one-time rescue impulse cannot free it,
    // fracture its original proxy into smaller bodies so gravity can finish
    // the fall. This avoids an intact slab floating indefinitely.
    const jammed = stall.current.nudges > 0 &&
      stall.current.seconds > 1.55 && clearance > 0.85;
    const catastrophicBeamJam = jammed &&
      part.material === "steel" && (part.kind === "beam" || part.kind === "column");
    if ((!breaks && !catastrophicBeamJam) ||
        (part.position[1] - at.y < 0.35 && !jammed)) return;
    if (!impact && speed > 0.25 && !jammed) return;
    const { x, y, z, w } = current.rotation();
    const turn = new Euler().setFromQuaternion(new Quaternion(x, y, z, w));
    debrisHazards.current.delete(hazardId);
    setLanded({
      part: {
        ...part,
        position: [at.x, at.y, at.z],
        rotation: [turn.x, turn.y, turn.z],
      },
      // ponytail: ground-debris count as the body budget; past it, break coarser.
      pieces:
        // A progressive collapse can release dozens of heavy sections.
        // Keep each structural impact coarse rather than multiplying every
        // falling slab into eight new Rapier bodies during the same event.
        debrisHazards.current.size > CRUMBLE_BUDGET
          ? 2
          : jammed ? 4
          : record.structural ? Math.min(
              detail === "high" && debrisHazards.current.size < 120 ? 6 : 4,
              crumbleCount(part),
            ) : crumbleCount(part),
    });
  });

  useEffect(() => {
    if (record.gravityFirst) {
      const current = body.current;
      if (current && record.inheritedLinearVelocity) {
        const [x, y, z] = record.inheritedLinearVelocity;
        current.setLinvel({ x, y, z }, true);
      }
      if (current && record.inheritedAngularVelocity) {
        const [x, y, z] = record.inheritedAngularVelocity;
        current.setAngvel({ x, y, z }, true);
      }
      return;
    }
    const impulseTimer = window.setTimeout(() => {
      body.current?.applyImpulse(
        {
          x: record.direction[0] * 0.16,
          y: -0.18,
          z: record.direction[2] * 0.16,
        },
        true,
      );
      body.current?.applyTorqueImpulse(
        {
          x: (part.level % 2 ? 1 : -1) * 0.025,
          y: 0.012,
          z: (part.level % 3 ? -1 : 1) * 0.025,
        },
        true,
      );
    }, 20);
    return () => {
      window.clearTimeout(impulseTimer);
    };
  }, [part.level, record.direction, record.gravityFirst, record.inheritedLinearVelocity, record.inheritedAngularVelocity]);

  useEffect(
    () => () => {
      debrisHazards.current.delete(hazardId);
      if (countedActive.current) {
        countedActive.current = false;
        onBodyActiveChangeRef.current?.(false);
      }
    },
    [debrisHazards, hazardId],
  );

  if (landed) {
    return (
      <FragmentCluster
        part={landed.part}
        record={record}
        debrisHazards={debrisHazards}
        count={landed.pieces}
        detail={detail}
      />
    );
  }

  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={part.position}
      rotation={part.rotation}
      restitution={0.02}
      friction={0.76}
      linearDamping={0.38}
      angularDamping={0.58}
      gravityScale={1.08}
      canSleep
      onSleep={() => {
        if (countedActive.current) {
          countedActive.current = false;
          onBodyActiveChangeRef.current?.(false);
        }
      }}
      onWake={() => {
        if (!landed && !countedActive.current) {
          countedActive.current = true;
          onBodyActiveChangeRef.current?.(true);
        }
      }}
    >
      <CuboidCollider
        args={debrisColliderHalfExtents(part.scale, 0.90)}
        friction={0.76}
        restitution={0.02}
      />
      <mesh receiveShadow scale={part.scale} raycast={() => {}}>
        <PartGeometry part={part} />
        <PartMaterial part={part} />
      </mesh>
    </RigidBody>
  );
});

// A shared, tiny local seam decal on nearby, still-attached wall pieces.
// This is not a physics body, and it disappears if the actual panel fails.
const damagedSeamsGeometry = new BufferGeometry();
damagedSeamsGeometry.setAttribute("position", new Float32BufferAttribute([
  -0.38, 0.28, 0, -0.16, 0.04, 0,
  -0.16, 0.04, 0, 0.03, 0.14, 0,
  0.03, 0.14, 0, 0.27, -0.12, 0,
  0.27, -0.12, 0, 0.41, -0.35, 0,
  -0.16, 0.04, 0, -0.28, -0.19, 0,
  0.27, -0.12, 0, 0.11, -0.37, 0,
], 3));

const BuildingPart = memo(function BuildingPart({
  part,
  fracture,
  onTarget,
  onHover,
  debrisHazards,
  detail,
  scarred = false,
}: {
  part: BuildingPartSpec;
  fracture?: FractureRecord;
  onTarget: (target: TargetSelection) => void;
  onHover?: (id: string | null) => void;
  debrisHazards: DebrisHazardRegistry;
  detail: IndustrialGraphicsSettings["debrisDetail"];
  scarred?: boolean;
}) {
  const pressStart = useRef<{
    pointerId: number;
    pointerType: string;
    clientX: number;
    clientY: number;
    point: Vec3;
  } | null>(null);
  const onTargetRef = useRef(onTarget);
  onTargetRef.current = onTarget;
  const partRef = useRef(part);
  partRef.current = part;

  const resolvePress = (up: { pointerId: number; clientX: number; clientY: number }) => {
    const start = pressStart.current;
    if (!start || start.pointerId !== up.pointerId) return false;
    pressStart.current = null;
    if (isLabTapBlocked(up.pointerId)) return false;
    if (
      Math.hypot(up.clientX - start.clientX, up.clientY - start.clientY) >
      tapDragLimit(start.pointerType)
    ) {
      return false;
    }
    const p = partRef.current;
    onTargetRef.current({
      point: start.point,
      partId: p.id,
      label: `${p.kind} - level ${p.level + 1}`,
    });
    return true;
  };

  useEffect(() => {
    const onWindowPointerUp = (event: PointerEvent) => {
      resolvePress(event);
    };
    const onWindowPointerCancel = (event: PointerEvent) => {
      if (pressStart.current?.pointerId === event.pointerId) {
        pressStart.current = null;
      }
    };
    window.addEventListener("pointerup", onWindowPointerUp);
    window.addEventListener("pointercancel", onWindowPointerCancel);
    return () => {
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", onWindowPointerCancel);
    };
  }, []);

  if (
    fracture?.structural &&
    (part.kind === "window" || part.kind === "detail")
  ) {
    return null;
  }
  if (fracture?.structural) {
    return (
      <StructuralDebris
        part={part}
        record={fracture}
        debrisHazards={debrisHazards}
        detail={detail}
      />
    );
  }
  if (fracture) {
    const groundPier = part.kind === "column" &&
      part.material === "concrete" &&
      part.position[1] - part.scale[1] / 2 < 1.1;
    return (
      <>
        <FragmentCluster
          part={part}
          record={fracture}
          debrisHazards={debrisHazards}
          detail={detail}
        />
        {groundPier && <ExposedRebar part={part} />}
      </>
    );
  }

  const beginPointer = (event: ThreeEvent<PointerEvent>) => {
    // Primary button or touch/pen strikes; right-drag pans the camera.
    const primaryInput =
      event.button === 0 || event.pointerType === "touch" || event.pointerType === "pen";
    if (primaryInput && !isLabTapBlocked(event.pointerId)) {
      event.stopPropagation();
      pressStart.current = {
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        clientX: event.clientX,
        clientY: event.clientY,
        point: [event.point.x, event.point.y, event.point.z],
      };
    } else {
      pressStart.current = null;
    }
  };

  const selectPart = (event: ThreeEvent<PointerEvent>) => {
    if (resolvePress(event)) {
      event.stopPropagation();
    }
  };

  const visual = (
    <mesh
      castShadow={part.kind !== "window" && part.kind !== "detail"}
      receiveShadow={part.kind !== "window"}
      scale={part.scale}
      onPointerDown={beginPointer}
      onPointerUp={selectPart}
      onPointerCancel={() => {
        pressStart.current = null;
      }}
      onPointerEnter={(event) => {
        event.stopPropagation();
        onHover?.(part.id);
        document.body.style.cursor = "crosshair";
      }}
      onPointerLeave={() => {
        onHover?.(null);
        document.body.style.cursor = "";
      }}
    >
      {scarred && part.kind === "wall"
        ? <ScarredWallGeometry seed={part.id} />
        : <PartGeometry part={part} />}
      <PartMaterial part={part} scarred={scarred} />
      {scarred && part.kind === "wall" && (
        <MasonryDamagePatch seed={part.id} />
      )}
      {scarred && part.kind === "wall" && (
        <lineSegments position={[0, 0, 0.5035]} raycast={() => {}}>
          <primitive object={damagedSeamsGeometry} attach="geometry" />
          <lineBasicMaterial color="#4b382f" transparent opacity={0.72}
            depthWrite={false} />
        </lineSegments>
      )}
    </mesh>
  );
  // Decorative parts still take damage and spawn debris, but do not need
  // separate fixed Rapier bodies before being struck. This is a significant
  // reduction in broad-phase proxies for the assembled hero.
  if (
    part.id.startsWith("industrial-") &&
    (part.kind === "detail" || part.kind === "window" || part.kind === "door")
  ) {
    return (
      <group position={part.position} rotation={part.rotation}>
        {visual}
      </group>
    );
  }
  return (
    <RigidBody
      type="fixed"
      colliders={part.shape === "cylinder" ? "hull" : "cuboid"}
      position={part.position}
      rotation={part.rotation}
    >
      {visual}
    </RigidBody>
  );
});


// M2 performance discipline: architectural micro-detail is one batched draw
// per palette/material group, NOT a separate Rapier collider or mesh draw call
// for each vent, window rail or bolt. Modules are owned by real destructible
// parts; their instances disappear when that parent fractures.
const industrialArtMaterials: Record<IndustrialArtColor, MeshStandardMaterial> =
  Object.fromEntries(
    Object.entries(INDUSTRIAL_ART_COLORS).map(([key, color]) => [
      key,
      new MeshStandardMaterial({
        color,
        metalness: ["darkSteel", "oxide", "shadow"].includes(key) ? 0.43 : 0.04,
        roughness: key === "glass" ? 0.48 : 0.84,
      }),
    ]),
  ) as Record<IndustrialArtColor, MeshStandardMaterial>;

function IndustrialHeroDetailBatch({
  items,
  fractures,
  color,
  shape,
}: {
  items: IndustrialArtDetail[];
  fractures: Record<string, FractureRecord>;
  color: IndustrialArtColor;
  shape: IndustrialArtDetail["shape"];
}) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const current = mesh.current;
    if (!current) return;
    const dummy = new Object3D();
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const alive = !fractures[item.anchorId];
      dummy.position.set(...item.position);
      dummy.rotation.set(...item.rotation);
      dummy.scale.set(
        alive ? item.scale[0] : 0,
        alive ? item.scale[1] : 0,
        alive ? item.scale[2] : 0,
      );
      dummy.updateMatrix();
      current.setMatrixAt(index, dummy.matrix);
    }
    current.instanceMatrix.needsUpdate = true;
  }, [items, fractures]);
  return (
    <instancedMesh
      ref={mesh}
      args={[
        shape === "box" ? heroBoxGeometry : heroCylinderGeometry,
        industrialArtMaterials[color],
        items.length,
      ]}
      castShadow={false}
      receiveShadow
      frustumCulled={false}
      raycast={() => {}}
    />
  );
}


/** One tiny painted shop sign decal; the original 3D orange sign is its mount. */
function IndustrialHeroSign({
  visible,
}: {
  visible: boolean;
}) {
  const texture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 144;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, 1024, 144);
    ctx.fillStyle = "rgba(67,53,42,.40)";
    ctx.fillRect(5, 9, 1014, 128);
    ctx.strokeStyle = "rgba(242,205,153,.68)";
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 17, 995, 111);
    ctx.fillStyle = "#eee0bd";
    ctx.font = "bold 72px Arial, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("INDUSTRIAL WORKS", 43, 95);
    ctx.fillStyle = "#d5c39f";
    ctx.fillRect(810, 47, 3, 55);
    ctx.font = "bold 42px Arial, sans-serif";
    ctx.fillText("07", 836, 93);
    // Repeatable, hand-faded horizontal paint losses, no expensive PBR decal.
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 55; i++) {
      const x = (i * 173 + 47) % 980 + 20;
      const y = (i * 61 + 23) % 116 + 12;
      ctx.fillRect(x, y, 7 + (i % 4) * 3, i % 3 ? 2 : 3);
    }
    ctx.globalCompositeOperation = "source-over";
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    result.anisotropy = 4;
    return result;
  }, []);
  useEffect(() => () => texture?.dispose(), [texture]);
  if (!texture || !visible) return null;
  return (
    <mesh
      position={[3.2 - 2.75 * 1.55, 2.48 * 1.75, (3.14 + 0.505) * 1.5]}
      scale={[3.10 * 1.55, 0.27 * 1.75, 1]}
      raycast={() => {}}
      renderOrder={1}
    >
      <planeGeometry args={[1,1]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
        toneMapped={false}
      />
    </mesh>
  );
}

function IndustrialHeroDetails({
  parts,
  fractures,
}: {
  parts: BuildingPartSpec[];
  fractures: Record<string, FractureRecord>;
}) {
  const batches = useMemo(() => {
    const groups = new Map<string, {
      shape: IndustrialArtDetail["shape"];
      color: IndustrialArtColor;
      items: IndustrialArtDetail[];
    }>();
    for (const detail of createIndustrialHeroArt(parts)) {
      const key = `${detail.shape}:${detail.color}`;
      let batch = groups.get(key);
      if (!batch) {
        batch = { shape: detail.shape, color: detail.color, items: [] };
        groups.set(key, batch);
      }
      batch.items.push(detail);
    }
    return [...groups.values()];
  }, [parts]);
  const signPart = parts.find(
    (part) => part.kind === "detail" &&
      part.color === "#b85e29" &&
      part.position[2] > 0,
  );
  return (
    <>
      <IndustrialHeroSign visible={!signPart || !fractures[signPart.id]} />
      {batches.map((batch) => (
        <IndustrialHeroDetailBatch
          key={`${batch.shape}:${batch.color}`}
          {...batch}
          fractures={fractures}
        />
      ))}
    </>
  );
}

/** Rebar stubs are visual aftermath only; structural support is computed
 * from the actual columns/piers, not from decorative reinforcement meshes. */
function ExposedRebar({ part }: { part: BuildingPartSpec }) {
  const floorY = Math.max(0.16, part.position[1] - part.scale[1] / 2);
  return <group>
    {[-1, 0, 1].map((side) => (
      <mesh key={side} position={[
        part.position[0] + side * Math.min(0.13, part.scale[0] * 0.21),
        floorY + 0.42,
        part.position[2] - 0.06
      ]} castShadow={false} raycast={() => {}}>
        <cylinderGeometry args={[0.027, 0.027, 0.84, 6]} />
        <meshStandardMaterial color="#65554b" metalness={0.32}
          roughness={0.83}/>
      </mesh>
    ))}
  </group>;
}

function BuildingAssembly({
  scene, soundMuted = false,
  tool,
  pulse,
  resetToken,
  target,
  onTarget,
  onDamage,
  onFailures,
  onStress,
  onProgress,
  debrisHazards,
  playbackRate,
  blast,
  detail = "medium",
  partsOverride,
  environmentDefinition,
  onEfficiencyTierChange,
}: {
  scene: ScenePreset; soundMuted?: boolean;
  partsOverride?: readonly BuildingPartSpec[];
  environmentDefinition?: EnvironmentDefinition;
  tool: ToolId;
  pulse: number;
  resetToken: number;
  target: TargetSelection;
  onTarget: (target: TargetSelection) => void;
  onDamage: (value: number) => void;
  /** Failed part ids, oldest first. */
  onFailures: (records: { id: string; tool: ToolId }[]) => void;
  onStress: (status: string) => void;
  onProgress: (progress: DemolitionProgress) => void;
  debrisHazards: DebrisHazardRegistry;
  playbackRate: number;
  blast: Blast | null;
  detail?: IndustrialGraphicsSettings["debrisDetail"];
  onEfficiencyTierChange?: (tier: EfficiencyTier) => void;
}) {
  const parts = useMemo(() => withHeroInteriors(scene, partsOverride ?? createBuilding(scene)), [partsOverride, scene]);
  const authoredMachiya = scene.id === "village" && parts.length > 0 && parts.every(p => p.id.startsWith("village-machiya-"));
  const authoredRural = isRuralV14Frame(scene.id, parts);
  const authoredCivic = scene.id === "civic" && parts.length > 0 && parts.every(p => p.id.startsWith("civic-"));
  const authoredMetro = scene.id === "metro" && parts.length > 0 && parts.every(p => p.id.startsWith("metro-"));
  // Shared engine opt-ins; the accepted Industrial branch retains its V14 defaults.
  const advancedStructure = scene.id === "industrial" || authoredMachiya || authoredRural ||
    (authoredCivic && CIVIC_CAPABILITIES.structuralReliability) ||
    (authoredMetro && METRO_CAPABILITIES.gravityStructuralPipeline);
  const gravityFirst = scene.id === "industrial" || authoredMachiya || authoredRural ||
    (authoredCivic && CIVIC_CAPABILITIES.gravityFirst) ||
    (authoredMetro && METRO_CAPABILITIES.gravityStructuralPipeline);
  const roofFracture = scene.id === "industrial" || authoredMachiya || authoredRural ||
    (authoredCivic && CIVIC_CAPABILITIES.boxRoofFracture) ||
    (authoredMetro && METRO_CAPABILITIES.gravityStructuralPipeline);
  const coherentFrame = (part: BuildingPartSpec) => isCoherentFrameMember(part) ||
    ((authoredMachiya || authoredRural) && part.material === "wood" && (part.kind === "column" || part.kind === "beam"));
  const partsById = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts]);
  // Keep pick handlers stable across damage/UI state changes. The ref always
  // dispatches to the latest tool/contract state, not a stale closure.
  const targetHandler = useRef(onTarget);
  targetHandler.current = onTarget;
  const dispatchTarget = useCallback((selection: TargetSelection) => {
    targetHandler.current(selection);
  }, []);
  const structuralReliability = useMemo(
    () => advancedStructure ? new StructuralReliability(parts, authoredMachiya ? createMachiyaStructure(parts) : authoredRural ? ruralFarmhouseStructure(parts) : undefined) : null,
    [parts, advancedStructure, authoredMachiya, authoredRural],
  );
  // Localized fracture owns material removal; bearing graph owns support prediction.
  const localFracture = useMemo(() => {
    const engine = new LocalFractureSystem({ budget: detail, gravityFirst });
    engine.registerParts(parts.filter(roofFracture ? isIndustrialFractureEligiblePart : isFractureEligiblePart)
      .map(part => toFracturePart(part, authoredMachiya ? machiyaFinish(part) : authoredRural ? ruralFinish(part) : undefined, roofFracture)));
    return engine;
  }, [parts, scene.id]);
  const [localRevisions, setLocalRevisions] = useState<Record<string, number>>({});
  useEffect(() => { localFracture.debrisPool.setBudget(detail); }, [localFracture, detail]);
  const { camera, gl } = useThree();
  const [fractures, setFractures] = useState<Record<string, FractureRecord>>(
    {},
  );
  const [detachedChunks, setDetachedChunks] = useState<
    Array<{ id: string; part: BuildingPartSpec; record: FractureRecord }>
  >([]);
  const [compoundClusters, setCompoundClusters] = useState<CompoundClusterSpec[]>([]);
  const compoundOwnedIds = useRef<Set<string>>(new Set());
  const simScheduler = useRef(new SimTickScheduler());
  const pendingIndustrialReleases = useRef(new Set<string>());
  const industrialReleaseCursor = useRef(0);
  const lastIndustrialAssessmentKey = useRef("");
  const continuityCache = useRef(new Map<string, {
    revision: number; analysis: PartContinuityAnalysis;
  }>());
  const lastIndustrialAssessmentSource = useRef<FractureRecord | null>(null);
  const failedPartIds = useMemo(() => Object.keys(fractures), [fractures]);
  const suppressLiveRevisionRef = useRef(false);
  const publishLocalRevision = useCallback((id: string, revision: number) => {
    setLocalRevisions(current => current[id] === revision ? current : { ...current, [id]: revision });
  }, []);
  const latestFractures = useRef(fractures);
  latestFractures.current = fractures;
  const secondaryImpactDedupe = useRef<Set<string>>(new Set());
  const secondaryImpactCount = useRef(0);
  const clusterSessionId = useRef(0);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const activeStructuralBodies = useRef(0);
  const handleBodyActiveChange = useCallback((active: boolean) => {
    activeStructuralBodies.current = Math.max(
      0,
      activeStructuralBodies.current + (active ? 1 : -1),
    );
  }, []);
  const collapseHandoffMode = useRef<
    Map<string, { mode: "rigid" | "pool" | "compound"; rigidPart?: BuildingPartSpec }>
  >(new Map());
  const detachedChunkIds = useRef<Set<string>>(new Set());
  const visiblyCracked = useMemo(() => {
    // Industrial parts render real fracture cracks directly on FracturePartMesh.
    if (advancedStructure) return new Set<string>();
    const broken = parts.filter(part =>
      fractures[part.id] &&
      ["wall", "column", "beam", "slab", "foundation"].includes(part.kind));
    const result = new Set<string>();
    for (const part of parts) {
      if (fractures[part.id] || part.kind !== "wall") continue;
      const adjacent = broken.some(edge => {
        const dy = Math.abs(edge.position[1] - part.position[1]);
        return dy < Math.max(2.25, edge.scale[1] / 2) &&
          distanceToPart(edge.position, part) < 1.2;
      });
      if (adjacent) result.add(part.id);
      if (result.size >= 30) break;
    }
    return result;
  }, [fractures, parts, scene.id]);
  const lastProcessedPulse = useRef(0);
  const lastStructuralImpact = useRef<FractureRecord | null>(null);
  const accumulatedStress = useRef<Record<string, number>>({});
  const collapseHandledKeys = useRef(new Set<string>());
  const waveTimers = useRef<number[]>([]);
  const strikeTimers = useRef<Set<number>>(new Set());
  const clearWaves = () => {
    waveTimers.current.forEach((timer) => window.clearTimeout(timer));
    waveTimers.current = [];
    simScheduler.current.clear();
    pendingIndustrialReleases.current.clear();
    industrialReleaseCursor.current = simScheduler.current.currentTime;
  };
  const clearStrikes = () => {
    strikeTimers.current.forEach((timer) => window.clearTimeout(timer));
    strikeTimers.current.clear();
  };
  useEffect(() => () => {
    clearWaves();
    clearStrikes();
  }, []);

  useFrame((_, delta) => {
    secondaryImpactDedupe.current.clear();
    secondaryImpactCount.current = 0;
    simScheduler.current.advance(delta, playbackRate, advancedStructure ? 1 : Infinity);
  });

  useEffect(() => {
    clearWaves();
    clearStrikes();
    simScheduler.current.reset();
    industrialReleaseCursor.current = 0;
    lastIndustrialAssessmentKey.current = "";
    continuityCache.current.clear();
    lastIndustrialAssessmentSource.current = null;
    secondaryImpactDedupe.current.clear();
    secondaryImpactCount.current = 0;
    clusterSessionId.current += 1;
    structuralReliability?.reset();
    lastBlast.current = 0;
    lastProcessedPulse.current = 0;
    localFracture.reset();
    setLocalRevisions({});
    setFractures({});
    setDetachedChunks([]);
    setCompoundClusters([]);
    compoundOwnedIds.current.clear();
    setHoveredPartId(null);
    activeStructuralBodies.current = 0;
    collapseHandoffMode.current.clear();
    detachedChunkIds.current.clear();
    accumulatedStress.current = {};
    collapseHandledKeys.current.clear();
    lastStructuralImpact.current = null;
    onDamage(0);
    onProgress(assessDemolitionProgress(parts, new Set<string>()));
    onStress("Load paths stable");
  }, [localFracture, onDamage, onProgress, onStress, parts, resetToken, scene.id, structuralReliability]);

  // One strike: stress parts near the point and fail those past their
  // strength. Player tool uses and the gas-leak blast both come through here.
  const scheduleStrike = useCallback(
    (strikeTool: ToolId, strikeTarget: TargetSelection, impactId: number) => {
      const impactDirection = new Vector3(
        strikeTarget.point[0] - camera.position.x,
        0,
        strikeTarget.point[2] - camera.position.z,
      );
      if (impactDirection.lengthSq() < 0.01) impactDirection.set(-1, 0, 0);
      impactDirection.normalize();
      const record: FractureRecord = {
        tool: strikeTool,
        point: strikeTarget.point,
        direction: [impactDirection.x, 0, impactDirection.z],
        impactId,
        ...(gravityFirst ? { gravityFirst: true } : {}),
      };
      const isIndustrial = scene.id === "industrial" || authoredMetro;
      const strikeRadius = isIndustrial && strikeTool === "dynamite"
        ? 3.45
        : isIndustrial && strikeTool === "hammer"
          ? 1.05
          : impactRadii[strikeTool];
      const strikeLimit = isIndustrial && strikeTool === "dynamite"
        ? 16
        : impactPartLimits[strikeTool];
      const nearby = selectStrikeCandidates(
        parts,
        strikeTarget.partId,
        (part) => distanceToPart(strikeTarget.point, part),
        strikeRadius,
        strikeLimit,
      );

      const fractureTimer = window.setTimeout(
        () => {
          strikeTimers.current.delete(fractureTimer);
          // M3.1-B: authoritative visual contact notification; no extra damage
          // or collider is produced by the machinery renderer.
          gl.domElement.dispatchEvent(new CustomEvent<MachineImpactDetail>(M31_IMPACT_EVENT, {
            detail: { type: "m31:tool-impact", tool: strikeTool, pulse: impactId, point: strikeTarget.point },
          }));
          if (gravityFirst) {
            const hitPart = partsById.get(strikeTarget.partId);
            gl.domElement.dispatchEvent(new CustomEvent("m3-tool-impact", {
              detail: {
                position: strikeTarget.point,
                material: hitPart ? ((authoredMachiya ? machiyaFinish(hitPart) : authoredRural ? ruralFinish(hitPart) : undefined) ?? hitPart.material) : "concrete",
                strength: strikeTool === "dynamite" ? 0.96 : strikeTool === "hammer" ? 0.62 : 0.78,
                tool: strikeTool,
              },
            }));
          }
          const failedParts: BuildingPartSpec[] = [];
          const revisionUpdates: Record<string, number> = {};
          const processedStrikeIds = new Set<string>();
          let targetStress = accumulatedStress.current[strikeTarget.partId] ?? 0;
          suppressLiveRevisionRef.current = advancedStructure;
          try {
            for (const part of nearby) {
              if (processedStrikeIds.has(part.id)) continue;
              processedStrikeIds.add(part.id);
              if (advancedStructure && (compoundOwnedIds.current.has(part.id) ||
                  (collapseHandoffMode.current.has(part.id) && !pendingIndustrialReleases.current.has(part.id)))) continue;
              const distance = distanceToPart(strikeTarget.point, part);
              const proximity =
                part.id === strikeTarget.partId
                  ? 1
                  : isIndustrial && strikeTool === "dynamite"
                    ? MathUtils.clamp(1 - (distance / strikeRadius) * 0.72, 0.28, 0.94)
                    : MathUtils.clamp(1 - distance / strikeRadius, 0.22, 0.82);
              if (localFracture.hasPart(part.id)) {
                const result = localFracture.requestFracture({
                  partId: part.id, position: strikeTarget.point,
                  direction: record.direction, radius: strikeRadius,
                  energy: toolEnergy[strikeTool] * proximity / materialResistanceFactor(environmentDefinition, part.material), toolId: strikeTool,
                });
                if (result.damagedCells.length)
                  revisionUpdates[part.id] = localFracture.getPartRevision(part.id);
                if (part.id === strikeTarget.partId)
                  targetStress = 1 - result.structuralIntegrityChanges.after;
                // Report complete local material loss to the existing failure graph;
                // partial damage remains attached pending structural-team decisions.
                if (result.structuralIntegrityChanges.after <= 0.08)
                  failedParts.push(part);
                continue;
              }
              // Unsupported primitive shapes still use the V4_M2_10 path.
              const previous = accumulatedStress.current[part.id] ?? 0;
              const next =
                previous +
                (toolStress[strikeTool] * proximity) /
                  (partStrength[part.kind] * materialStrength[part.material] *
                    materialResistanceFactor(environmentDefinition, part.material));
              accumulatedStress.current[part.id] = next;
              if (part.id === strikeTarget.partId) targetStress = next;
              if (next >= 1) failedParts.push(part);
            }
          } finally {
            suppressLiveRevisionRef.current = false;
          }
          lastStructuralImpact.current = record;
          if (Object.keys(revisionUpdates).length)
            setLocalRevisions(current => ({ ...current, ...revisionUpdates }));

          if (failedParts.length === 0) {
            onStress(
              `${strikeTarget.label.split(" - ")[0]} at ${Math.min(99, Math.round(targetStress * 100))}% stress - holding`,
            );
            return;
          }

          onStress(
            `${failedParts.length} local elements failed - checking load paths`,
          );
          setFractures((current) => {
            const next = { ...current };
            failedParts.forEach((part) => {
              next[part.id] = record;
            });
            return next;
          });
        },
        (impactDelays[strikeTool] + (strikeTool === "plasma" ? 150 : 260)) / playbackRate,
      );
      strikeTimers.current.add(fractureTimer);
    },
    [camera, environmentDefinition, gl, localFracture, onStress, parts, playbackRate, scene.id],
  );

  useEffect(() => {
    if (pulse === 0) {
      lastProcessedPulse.current = 0;
      return;
    }
    if (lastProcessedPulse.current === pulse) return;
    lastProcessedPulse.current = pulse;
    scheduleStrike(tool, target, pulse);
  }, [pulse, scheduleStrike, target, tool]);

  // A free blast that is not a tool use (rule 20's dormant gas leak).
  const lastBlast = useRef(0);
  useEffect(() => {
    if (!blast || lastBlast.current === blast.id) return;
    lastBlast.current = blast.id;
    scheduleStrike(
      "dynamite",
      { point: blast.point, partId: "", label: "Gas leak blast" },
      blast.id,
    );
  }, [blast, scheduleStrike]);
  useEffect(() => {
    const failedIds = new Set(Object.keys(fractures));
    onDamage(MathUtils.clamp(Math.round((failedIds.size / parts.length) * 100), 0, 100));
    onProgress(assessDemolitionProgress(parts, failedIds));
    // Object keys keep insertion order: the order parts failed in.
    onFailures(
      Object.entries(fractures).map(([id, record]) => ({
        id,
        tool: record.tool,
      })),
    );
    // Forecast already-committed cascade members once. An external strike or
    // real secondary impact gets a new source record and rechecks immediately;
    // otherwise recheck when the queued release wave has drained.
    if (advancedStructure && pendingIndustrialReleases.current.size > 0 &&
        lastIndustrialAssessmentSource.current === lastStructuralImpact.current) return;
    const partialIntegrity = new Map<string, number>();
    const severedCutTopY = new Map<string, number>();
    const severedAnalyses = new Map<string, PartContinuityAnalysis>();
    const sectionFactors = new Map<string,number>();
    const readContinuity = (id: string): PartContinuityAnalysis => {
      const revision = localFracture.getPartRevision(id);
      const cached = continuityCache.current.get(id);
      if (cached?.revision === revision) return cached.analysis;
      const analysis = analyzePartContinuity(localFracture.getState(id));
      continuityCache.current.set(id, { revision, analysis });
      return analysis;
    };
    for (const part of parts) {
      if (!localFracture.hasPart(part.id) || failedIds.has(part.id)) continue;
      if (!(part.id in localRevisions)) continue;
      const continuity = readContinuity(part.id);
      const ratio = continuity.survivingRatio;
      if (ratio < .99999) partialIntegrity.set(part.id, ratio);
      if(advancedStructure && part.kind==="column" && ratio>0.08 &&
         continuity.isVerticalMember && continuity.minCrossSectionRatio < ratio*.8){
        // Do not conflate material loss with section strength. A narrow
        // surviving neck carries less than a uniform column of equal volume.
        sectionFactors.set(part.id,Math.max(.15,continuity.minCrossSectionRatio/ratio));
      }
      if (continuity.severed) {
        severedCutTopY.set(part.id, continuity.groundedTopY);
        severedAnalyses.set(part.id, continuity);
      }
    }
    if (failedIds.size === 0 && partialIntegrity.size === 0 && severedCutTopY.size === 0) return;

    const records = Object.values(fractures);
    const legacySource = records
      .filter((record) => !record.structural)
      .sort((first, second) => second.impactId - first.impactId)[0] ??
      records[records.length - 1] ?? lastStructuralImpact.current;
    const source = advancedStructure
      ? lastStructuralImpact.current ?? legacySource
      : legacySource;
    const severedSig = [...severedCutTopY.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([id, y]) => `${id}:${Number.isFinite(y) ? y.toFixed(2) : "inf"}`)
      .join(",");
    const collapseKey = source ? `${source.impactId}|${severedSig}` : "";
    if (!source) return;
    if (advancedStructure) {
      const key = `${collapseKey}|${[...failedIds].sort().join(",")}|${Object.keys(localRevisions)
        .sort().map(id => `${id}:${localRevisions[id]}`).join(",")}`;
      if (lastIndustrialAssessmentKey.current === key) return;
      lastIndustrialAssessmentKey.current = key;
      lastIndustrialAssessmentSource.current = lastStructuralImpact.current;
    } else if (collapseHandledKeys.current.has(collapseKey)) return;

    // Every part left without a load path falls, wherever it is. The analysis
    // covers all failures and mid-height cuts so far across all environments.
    const lostConnections=advancedStructure&&structuralReliability
      ? lostBearingConnections(parts,structuralReliability.engine,new Set(Object.keys(localRevisions)),
          failedIds,id=>localFracture.hasPart(id)?readContinuity(id):null)
      : [];
    const reliabilityResult = structuralReliability?.analyze(
      failedIds,
      partialIntegrity,
      severedCutTopY,
      lostConnections,
      sectionFactors,
    );
    const geometricFailure = structuralReliability
      ? []
      : analyzeStructuralSupport(parts, failedIds, severedCutTopY);
    const baseFailure = structuralReliability ? [] :
      scene.id === "industrial" ? analyzeCriticalBaseFailure(parts, failedIds) : [];
    const dependentFailure = structuralReliability
      ? []
      : analyzeDependentFailures(
          parts,
          failedIds,
          [...geometricFailure, ...baseFailure],
          severedCutTopY,
        );
    const forecast = new Set(reliabilityResult?.unsupportedIds ?? []);
    const unsupportedMap = new Map<string, BuildingPartSpec>(
      (structuralReliability
        ? parts.filter(part => forecast.has(part.id))
        : [...geometricFailure, ...baseFailure, ...dependentFailure]
      ).map(part => [part.id, part]),
    );

    const upperChunksToRelease: Array<{
      part: BuildingPartSpec;
      chunkInfo: ClusterContinuityInfo;
      chunkKey: string;
      originalVolume: number;
    }> = [];

    for (const [id, continuity] of severedAnalyses) {
      const part = partsById.get(id);
      if (!part) continue;
      if (!Number.isFinite(continuity.groundedTopY) || continuity.groundedClusterIds.length === 0) {
        if (!failedIds.has(id) && !unsupportedMap.has(id)) {
          unsupportedMap.set(id, part);
        }
        continue;
      }
      const state = localFracture.getState(id);
      for (const clusterId of continuity.detachedClusterIds) {
        const chunkInfo = continuity.clusters.find((c) => c.clusterId === clusterId);
        if (!chunkInfo) continue;
        const chunkKey = advancedStructure ? `${id}:upper:${clusterId}` : `${id}:upper:${clusterId}:${source.impactId}`;
        if (detachedChunkIds.current.has(chunkKey)) continue;
        // Industrial records the key only when the island is actually scheduled.
        if (!advancedStructure) detachedChunkIds.current.add(chunkKey);
        upperChunksToRelease.push({
          part,
          chunkInfo,
          chunkKey,
          originalVolume: state.originalVolume,
        });
      }
    }

    const unsupported = Array.from(unsupportedMap.values());
    if (advancedStructure && structuralReliability && reliabilityResult) {
      // The structural graph remains authoritative. Do not add healthy parts to
      // the forecast, and never recreate an already damaged masonry shell.
      // New damage appends deduplicated work rather than clearing queued waves.
      const pending = pendingIndustrialReleases.current;
      const fresh = unsupported.filter(part =>
        !failedIds.has(part.id) && !pending.has(part.id) && !compoundOwnedIds.current.has(part.id));
      const structuralRecord: FractureRecord = { ...source, structural: true, gravityFirst: true };
      const scheduler = simScheduler.current;
      const center: Vec3 = [0, 0, 0];
      for (const part of parts) {
        center[0] += part.position[0] / Math.max(1, parts.length);
        center[1] += part.position[1] / Math.max(1, parts.length);
        center[2] += part.position[2] / Math.max(1, parts.length);
      }
      const predicted = reliabilityResult.overturningDirection ??
        reliabilityResult.clusters.find(cluster => cluster.toppleDirection)?.toppleDirection;
      const direction = resolveCollapseDirection(predicted, center, source.point);
      const attachedTrim = new Map<string, string[]>();
      const attachedTrimIds = new Set<string>();
      const scheduleAt = (at: number, key: string, run: () => void) => {
        scheduler.schedule(key, Math.max(0, at - scheduler.currentTime), run);
      };
      const nextSlot = (duration: number) => {
        const start = Math.max(scheduler.currentTime + 0.07, industrialReleaseCursor.current);
        industrialReleaseCursor.current = start + duration;
        return start;
      };
      const publishFailures = (ids: readonly string[]) => {
        if (ids.length === 0) return;
        for (const id of ids) {
          for (const trimId of attachedTrim.get(id) ?? []) pending.delete(trimId);
        }
        setFractures(current => {
          let next = current;
          for (const id of ids) {
            if (!next[id]) {
              if (next === current) next = { ...current };
              next[id] = structuralRecord;
            }
            for (const trimId of attachedTrim.get(id) ?? []) {
              if (next[trimId]) continue;
              if (next === current) next = { ...current };
              next[trimId] = structuralRecord;
            }
          }
          return next;
        });
      };
      const publishRevision = (updates: Record<string, number>) => {
        const entries = Object.entries(updates);
        if (entries.length)
          setLocalRevisions(current => entries.some(([id, revision]) => current[id] !== revision)
            ? { ...current, ...updates } : current);
      };
      const crumble = (part: BuildingPartSpec, dir: CollapseDirection | null, fraction: number,
        updates: Record<string, number>, verticalBias = 0.85) => {
        if (!localFracture.hasPart(part.id) || compoundOwnedIds.current.has(part.id)) return;
        const result = localFracture.crumbleUnsupportedPart(part.id, dir, fraction, verticalBias);
        const update = result.survivingGeometryUpdates[0];
        if (update) updates[part.id] = update.revision;
      };

      // Only uncut, directly bonded steel frame members may form full-shape
      // compound bodies. Brick, concrete, glazing, damaged steel and other
      // fracture-grid members shed their actual surviving cells instead.
      const freshById = new Map(fresh.map(part => [part.id, part]));
      const compoundIds = new Set<string>();
      const frameSpecs: CompoundClusterSpec[] = [];
      const engine = structuralReliability.engine;
      // The solver has already marked these authored non-physical trim pieces
      // failed. Hide them with the nearest failing bearing/attachment owner,
      // so gutters, pipes and decorative plates never hang after their walls go.
      const possibleOwners = fresh.filter(p => p.kind !== "detail");
      for (const part of fresh) {
        if (part.kind !== "detail" || localFracture.hasPart(part.id) || !possibleOwners.length) continue;
        const supports = new Set(engine.elements.get(part.id)?.supports ?? []);
        const bonded = possibleOwners.filter(owner => supports.has(owner.id));
        const candidates = bonded.length ? bonded : possibleOwners;
        let owner = candidates[0];
        let best = Infinity;
        for (const candidate of candidates) {
          const dx = candidate.position[0] - part.position[0];
          const dy = candidate.position[1] - part.position[1];
          const dz = candidate.position[2] - part.position[2];
          const distance = dx * dx + 2 * dy * dy + dz * dz;
          if (distance < best) { best = distance; owner = candidate; }
        }
        const ids = attachedTrim.get(owner.id) ?? [];
        ids.push(part.id);
        attachedTrim.set(owner.id, ids);
        attachedTrimIds.add(part.id);
        pending.add(part.id);
      }
      const isIntactFrame = (part: BuildingPartSpec) => {
        if (!coherentFrame(part) || !localFracture.hasPart(part.id) ||
            !engine.elements.get(part.id)?.structural) return false;
        const state = localFracture.getState(part.id);
        return state.removedVolume <= 1e-7 && state.cells.every(cell => cell.stage === "intact");
      };
      const frameCandidates = new Set(fresh.filter(isIntactFrame).map(p => p.id));
      for (const plan of reliabilityResult.clusters) {
        const ids = plan.memberIds.filter(id => frameCandidates.has(id) && !compoundIds.has(id));
        const allowed = new Set(ids);
        const bonds: [string, string][] = [];
        for (const id of ids) {
          for (const supporter of engine.elements.get(id)?.supports ?? []) {
            if (allowed.has(supporter) && engine.isConnectionActive(structuralConnectionId(supporter, id)))
              bonds.push([supporter, id]);
          }
        }
        for (const group of connectedSections(ids, bonds)) {
          // Do not arbitrarily cut an oversized connected frame into touching
          // compound bodies. Its members use the bounded individual path.
          if (group.length < 2 || group.length > 22) continue;
          const specs = buildCompoundClusterSpecs(
            { ...plan, id: `${plan.id}:frame:${group[0]}`, memberIds: group },
            freshById, 22, `s${clusterSessionId.current}-i${source.impactId}`,
          );
          for (const spec of specs) {
            frameSpecs.push(spec);
            for (const member of spec.members) compoundIds.add(member.part.id);
          }
        }
      }

      const originY = source.point[1];
      const failureMode = classifyFailureOrigin(fresh, originY, direction !== null);
      const supportLevel = new Map<string, number>();
      for (const part of fresh) {
        const elem = engine.elements.get(part.id);
        supportLevel.set(part.id, elem ? elem.position[1] - elem.size[1] * 0.5 : part.position[1] - part.scale[1] * 0.5);
      }
      const orderOpts = { originY, mode: failureMode, supportLevel };
      const originVerticalBias = failureMode === "base" ? -0.65 : failureMode === "mid" ? -0.2 : 0.85;

      const brittle = orderProgressiveFailures(fresh.filter(part =>
        !frameCandidates.has(part.id) && !compoundIds.has(part.id) && localFracture.hasPart(part.id)), direction, orderOpts);
      const other = orderProgressiveFailures(fresh.filter(part =>
        !compoundIds.has(part.id) && !attachedTrimIds.has(part.id) &&
        (frameCandidates.has(part.id) || !localFracture.hasPart(part.id))), direction, orderOpts);

      // Loose upper islands from a real mid-height cut have already lost
      // continuity. Detach exact cells; never replace with an intact AABB.
      const freshIds = new Set(fresh.map(part => part.id));
      const unavailableIds = new Set([...failedIds, ...compoundOwnedIds.current]);
      const damagedIds = new Set(Object.keys(localRevisions));
      const existingIslands = new Set(upperChunksToRelease.map(entry => entry.chunkKey));
      // Catch disconnected masonry that the part-level graph can still
      // consider stable. Test actual surviving cluster bounds, not just
      // the original full box or a percentage of material remaining.
      for (const entry of findIsolatedClusters(parts, localFracture, damagedIds,
          unavailableIds, readContinuity)) {
        const chunkKey = `${entry.part.id}:upper:${entry.chunkInfo.clusterId}`;
        if (existingIslands.has(chunkKey) || detachedChunkIds.current.has(chunkKey)) continue;
        upperChunksToRelease.push({ ...entry, chunkKey });
        existingIslands.add(chunkKey);
      }
      const loose = upperChunksToRelease.filter(entry =>
        !freshIds.has(entry.part.id) && !pending.has(entry.part.id) &&
        !detachedChunkIds.current.has(entry.chunkKey));
      for (let i = 0; i < loose.length; i += 3) {
        const wave = loose.slice(i, i + 3);
        for (const entry of wave) detachedChunkIds.current.add(entry.chunkKey);
        const at = nextSlot(0.12);
        scheduleAt(at, `islands:${source.impactId}:${i}`, () => {
          const updates: Record<string, number> = {};
          suppressLiveRevisionRef.current = true;
          try {
            for (const entry of wave) {
              detachedChunkIds.current.delete(entry.chunkKey);
              const id = entry.part.id;
              if (pending.has(id) || latestFractures.current[id] || compoundOwnedIds.current.has(id)) continue;
              if (!localFracture.getSurvivingClusters(id).some(c => c.id === entry.chunkInfo.clusterId)) continue;
              const result = localFracture.detachCluster(id, entry.chunkInfo.clusterId, { emitDebris: true });
              if (result.survivingGeometryUpdates[0]) updates[id] = result.survivingGeometryUpdates[0].revision;
            }
          } finally {
            suppressLiveRevisionRef.current = false;
          }
          publishRevision(updates);
        });
      }

      // Crumble already-failed masonry in failure-origin-aware causal order. Each
      // small wave sheds edge/origin cells first, then releases remaining material.
      // Keep the intact geometry/physics owner until the cell grid removes it.
      for (let i = 0; i < brittle.length; i += 2) {
        const wave = brittle.slice(i, i + 2);
        for (const part of wave) pending.add(part.id);
        const at = nextSlot(0.095);
        scheduleAt(at, `crumble:${source.impactId}:${i}:start`, () => {
          const updates: Record<string, number> = {};
          suppressLiveRevisionRef.current = true;
          try {
            for (const part of wave) {
              if (latestFractures.current[part.id] || compoundOwnedIds.current.has(part.id)) continue;
              collapseHandoffMode.current.set(part.id, { mode: "pool" });
              crumble(part, direction, 0.38, updates, originVerticalBias);
            }
          } finally {
            suppressLiveRevisionRef.current = false;
          }
          publishRevision(updates);
        });
        scheduleAt(at + 0.06, `crumble:${source.impactId}:${i}:finish`, () => {
          const updates: Record<string, number> = {};
          const ids: string[] = [];
          suppressLiveRevisionRef.current = true;
          try {
            for (const part of wave) {
              if (!compoundOwnedIds.current.has(part.id)) {
                collapseHandoffMode.current.set(part.id, { mode: "pool" });
                crumble(part, direction, 1, updates, originVerticalBias);
                ids.push(part.id);
              }
              pending.delete(part.id);
            }
          } finally {
            suppressLiveRevisionRef.current = false;
          }
          publishRevision(updates);
          publishFailures(ids);
        });
      }

      // Once brittle material has shed, the genuine frame can rotate under
      // Rapier gravity. Recheck each member at handoff; a later strike may
      // have cut it during the progressive wave.
      for (const spec of frameSpecs) {
        for (const member of spec.members) pending.add(member.part.id);
        const at = nextSlot(0.11);
        scheduleAt(at, `frame:${spec.id}`, () => {
          const updates: Record<string, number> = {};
          const ids: string[] = [];
          const intact = spec.members.every(member =>
            !latestFractures.current[member.part.id] &&
            !compoundOwnedIds.current.has(member.part.id) && isIntactFrame(member.part));
          const canActivate = intact && activeStructuralBodies.current < MAX_STRUCTURAL_BODIES[detail];
          suppressLiveRevisionRef.current = true;
          try {
            for (const member of spec.members) {
              const id = member.part.id;
              pending.delete(id);
              if (compoundOwnedIds.current.has(id)) {
                ids.push(id);
                continue;
              }
              if (canActivate) {
                compoundOwnedIds.current.add(id);
                collapseHandoffMode.current.set(id, { mode: "compound" });
                const clusters = localFracture.getSurvivingClusters(id);
                for (const cluster of clusters) localFracture.detachCluster(id, cluster.id, { emitDebris: false });
                updates[id] = localFracture.getPartRevision(id);
              } else {
                collapseHandoffMode.current.set(id, { mode: "pool" });
                crumble(member.part, direction, 1, updates, originVerticalBias);
              }
              ids.push(id);
            }
          } finally {
            suppressLiveRevisionRef.current = false;
          }
          publishRevision(updates);
          publishFailures(ids);
          if (canActivate) setCompoundClusters(current => [...current, spec]);
        });
      }

      for (let i = 0; i < other.length; i += 3) {
        const wave = other.slice(i, i + 3);
        for (const part of wave) pending.add(part.id);
        const at = nextSlot(0.12);
        scheduleAt(at, `release:${source.impactId}:${i}`, () => {
          const updates: Record<string, number> = {};
          const ids: string[] = [];
          suppressLiveRevisionRef.current = true;
          try {
            for (const part of wave) {
              pending.delete(part.id);
              if (latestFractures.current[part.id] || compoundOwnedIds.current.has(part.id)) {
                ids.push(part.id);
                continue;
              }
              if (localFracture.hasPart(part.id) && !isIntactFrame(part)) {
                collapseHandoffMode.current.set(part.id, { mode: "pool" });
                crumble(part, direction, 1, updates, originVerticalBias);
              }
              ids.push(part.id);
            }
          } finally {
            suppressLiveRevisionRef.current = false;
          }
          publishRevision(updates);
          publishFailures(ids);
        });
      }
      if (fresh.length || loose.length) {
        onStress(`Progressive collapse: ${fresh.length} failed members, ${pending.size} queued`);
      } else if (pending.size === 0) {
        onStress(advancedStructure && structuralReliability &&
        [...structuralReliability.engine.elements.values()].some(e=>
          e.structural&&e.kind!=="foundation"&&e.integrity>0&&
          e.load/Math.max(1e-6,structuralReliability.engine.capacityFor(e))>=.82)
          ? "Load paths redistributed — high structural stress"
          : "Load paths redistributed - stable");
      }
      return;
    }
    clearWaves();

    if (unsupported.length === 0 && upperChunksToRelease.length === 0) {
      onStress("Load paths redistributed - stable");
      return;
    }
    collapseHandledKeys.current.add(collapseKey);

    onStress(reliabilityResult?.overturningIds.length
      ? `${unsupported.length} elements overturning in coherent section collapse`
      : reliabilityResult?.overloadedIds.length
        ? `${unsupported.length} elements releasing under redistributed load`
        : `${Math.max(unsupported.length, upperChunksToRelease.length)} unsupported elements collapsing`);
    const structuralRecord: FractureRecord = {
      ...source,
      structural: true,
    };

    const scheduleWave = (delaySec: number, run: () => void, key: string) => {
      if (advancedStructure) {
        simScheduler.current.schedule(key, delaySec, run);
      } else {
        waveTimers.current.push(
          window.setTimeout(run, (delaySec * 1000) / Math.max(0.05, playbackRate)),
        );
      }
    };

    // For Industrial Block, release coherent multi-member connected sections as
    // compound Rapier rigid bodies around their true COM so sections rotate and
    // topple naturally under gravity and surviving contact geometry.
    const compoundMemberIds = new Set<string>();
    const newCompoundSpecs: CompoundClusterSpec[] = [];
    if (advancedStructure && reliabilityResult && reliabilityResult.clusters.length > 0) {
      for (const plan of reliabilityResult.clusters) {
        const specs = buildCompoundClusterSpecs(
          plan,
          partsById,
          22,
          `s${clusterSessionId.current}-i${source.impactId}`,
        );
        for (const spec of specs) {
          if (spec.members.some((m) => compoundOwnedIds.current.has(m.part.id))) continue;
          newCompoundSpecs.push(spec);
          for (const m of spec.members) compoundMemberIds.add(m.part.id);
        }
      }
    }

    if (newCompoundSpecs.length > 0) {
      newCompoundSpecs.forEach((spec, idx) => {
        scheduleWave(
          0.26 + idx * 0.14,
          () => {
            if (activeStructuralBodies.current >= MAX_STRUCTURAL_BODIES[detail]) {
              // Respect active body budget: release individual pieces into budgeted rubble pool.
              setFractures((current) => {
                const next = { ...current };
                for (const m of spec.members) {
                  if (!next[m.part.id]) next[m.part.id] = structuralRecord;
                }
                return next;
              });
              return;
            }
            const revUpdates: Record<string, number> = {};
            for (const m of spec.members) {
              compoundOwnedIds.current.add(m.part.id);
              collapseHandoffMode.current.set(m.part.id, { mode: "compound" });
              if (localFracture.hasPart(m.part.id)) {
                const surviving = localFracture.getSurvivingClusters(m.part.id);
                for (const cl of surviving) {
                  localFracture.detachCluster(m.part.id, cl.id, { emitDebris: false });
                }
                revUpdates[m.part.id] = localFracture.getPartRevision(m.part.id);
              }
            }
            if (Object.keys(revUpdates).length) {
              setLocalRevisions((current) => ({ ...current, ...revUpdates }));
            }
            setFractures((current) => {
              const next = { ...current };
              for (const m of spec.members) {
                if (!next[m.part.id]) next[m.part.id] = structuralRecord;
              }
              return next;
            });
            setCompoundClusters((current) => [...current, spec]);
          },
          `compound:${spec.id}`,
        );
      });
    }

    const remainingUnsupported = unsupported.filter((p) => !compoundMemberIds.has(p.id));
    const releaseBatches = collapseWaves(parts, failedIds, remainingUnsupported)
      .flatMap(wave => Array.from(
        { length: Math.ceil(wave.length / 6) },
        (_, i) => wave.slice(i * 6, (i + 1) * 6)
      ));
    if (upperChunksToRelease.length > 0 && releaseBatches.length === 0) {
      releaseBatches.push([]);
    }
    releaseBatches.forEach((wave, index) => {
      scheduleWave(
        0.39 + index * 0.165,
        () => {
          if (index === 0 && upperChunksToRelease.length > 0) {
            const spawned: Array<{ id: string; part: BuildingPartSpec; record: FractureRecord }> = [];
            const revisionUpdates: Record<string, number> = {};
            for (const entry of upperChunksToRelease) {
              const { part, chunkInfo, chunkKey, originalVolume } = entry;
              if (!localFracture.hasPart(part.id) || compoundOwnedIds.current.has(part.id)) continue;
              const clusters = localFracture.getSurvivingClusters(part.id);
              if (!clusters.some((c) => c.id === chunkInfo.clusterId)) continue;
              const useRigid =
                chunkInfo.volume / Math.max(1e-5, originalVolume) > 0.18 &&
                activeStructuralBodies.current < MAX_STRUCTURAL_BODIES[detail];
              localFracture.detachCluster(part.id, chunkInfo.clusterId, {
                emitDebris: !useRigid,
              });
              revisionUpdates[part.id] = localFracture.getPartRevision(part.id);
              if (useRigid) {
                spawned.push({
                  id: chunkKey,
                  part: {
                    ...part,
                    id: chunkKey,
                    position: chunkInfo.boundsPosition,
                    scale: chunkInfo.boundsScale,
                  },
                  record: structuralRecord,
                });
              }
            }
            if (Object.keys(revisionUpdates).length) {
              setLocalRevisions((current) => ({ ...current, ...revisionUpdates }));
            }
            if (spawned.length) {
              setDetachedChunks((current) => [...current, ...spawned]);
            }
          }
          if (wave.length > 0) {
            setFractures((current) => {
              const next = { ...current };
              wave.forEach((part) => {
                if (!next[part.id]) next[part.id] = structuralRecord;
              });
              return next;
            });
          }
        },
        `wave:${source.impactId}:${index}`,
      );
    });
  }, [detail, fractures, localRevisions, localFracture, onDamage, onFailures, onProgress, onStress, parts, partsById, playbackRate, structuralReliability, scene.id]);

  // Hand collapsed structural box/glass parts off to StructuralDebris when dynamic
  // body budget permits, or fall back to budgeted DebrisPool rubble when shredded/capped.
  useEffect(() => {
    const revisions: Record<string, number> = {};
    let forceRender = false;
    let reservedRigid = activeStructuralBodies.current;
    for (const id of Object.keys(fractures)) {
      if (collapseHandoffMode.current.has(id)) continue;
      const part = partsById.get(id);
      const record = fractures[id];
      if (!part || !record) continue;

      if (!localFracture.hasPart(id)) {
        collapseHandoffMode.current.set(id, { mode: "rigid", rigidPart: part });
        continue;
      }

      const canRigid =
        Boolean(record.structural) &&
        (part.kind === "wall" ||
          part.kind === "column" ||
          part.kind === "beam" ||
          part.kind === "slab" ||
          part.kind === "roof");

      const state = localFracture.getState(id);
      const survivingRatio = state.survivingVolume / Math.max(1e-5, state.originalVolume);
      const clusters = localFracture.getSurvivingClusters(id);

      if (
        canRigid &&
        survivingRatio > 0.28 &&
        clusters.length > 0 &&
        reservedRigid < MAX_STRUCTURAL_BODIES[detail] &&
        (!advancedStructure || (coherentFrame(part) && state.removedVolume <= 1e-7 && state.cells.every(cell => cell.stage === "intact")))
      ) {
        reservedRigid++;
        let rigidPart = part;
        if (state.removedVolume > 1e-4) {
          const continuity = analyzePartContinuity(state);
          if (continuity.clusters.length > 0) {
            const largest = [...continuity.clusters].sort((a, b) => b.volume - a.volume)[0];
            rigidPart = {
              ...part,
              position: largest.boundsPosition,
              scale: largest.boundsScale,
            };
          }
        }
        collapseHandoffMode.current.set(id, { mode: "rigid", rigidPart });
        for (const cluster of clusters) {
          localFracture.detachCluster(id, cluster.id, { emitDebris: false });
        }
        revisions[id] = localFracture.getPartRevision(id);
        forceRender = true;
      } else {
        collapseHandoffMode.current.set(id, { mode: "pool" });
        if (advancedStructure) {
          const result = localFracture.crumbleUnsupportedPart(id, null, 1);
          const update = result.survivingGeometryUpdates[0];
          if (update) revisions[id] = update.revision;
        } else {
          for (const cluster of clusters) {
            localFracture.detachCluster(id, cluster.id, { emitDebris: true });
          }
          if (clusters.length) revisions[id] = localFracture.getPartRevision(id);
        }
      }
    }
    if (Object.keys(revisions).length || forceRender) {
      setLocalRevisions((current) => ({ ...current, ...revisions }));
    }
  }, [detail, fractures, localFracture, partsById, scene.id]);
  const handleCompoundSecondaryImpact = useCallback(
    (event: CompoundSecondaryImpactEvent): boolean => {
      const targetPart = event.targetPartId ? partsById.get(event.targetPartId) : undefined;
      const outcome = evaluateSecondaryImpact({
        sourceBodyId: event.clusterId,
        targetPartId: targetPart && !compoundOwnedIds.current.has(targetPart.id) &&
          !latestFractures.current[targetPart.id] && !pendingIndustrialReleases.current.has(targetPart.id)
          ? targetPart.id : null,
        targetMaterial: targetPart?.material,
        impactSpeed: event.impactSpeed,
        bodyMass: event.bodyMass,
        dropHeight: event.dropHeight,
        tickDedupeSet: secondaryImpactDedupe.current,
        tickImpactCount: secondaryImpactCount.current,
      });
      if (outcome.shouldDamageTarget && targetPart && localFracture.hasPart(targetPart.id)) {
        secondaryImpactCount.current += 1;
        const result = localFracture.requestFracture({
          partId: targetPart.id,
          position: event.contactPoint,
          direction: event.impactDirection,
          radius: outcome.radius,
          energy: outcome.energy / materialResistanceFactor(environmentDefinition, targetPart.material),
          toolId: "wrecking-ball",
        });
        const cascadeRecord: FractureRecord = {
          tool: "wrecking-ball",
          point: event.contactPoint,
          direction: event.impactDirection,
          impactId: Math.floor(performance.now()),
          structural: true,
          gravityFirst,
        };
        if (result.damagedCells.length > 0) {
          lastStructuralImpact.current = cascadeRecord;
          setLocalRevisions((current) => ({
            ...current,
            [targetPart.id]: localFracture.getPartRevision(targetPart.id),
          }));
        }
        if (result.structuralIntegrityChanges.after <= 0.08) {
          lastStructuralImpact.current = cascadeRecord;
          setFractures((current) =>
            current[targetPart.id] ? current : { ...current, [targetPart.id]: cascadeRecord },
          );
        }
      }
      return outcome.shouldSplitCluster;
    },
    [environmentDefinition, localFracture, partsById, scene.id],
  );

  const canSplitCompound = useCallback((spec: CompoundClusterSpec) =>
    spec.members.length <= Math.max(0, MAX_STRUCTURAL_BODIES[detail] - activeStructuralBodies.current),
    [detail]);

  const handleCompoundSplit = useCallback(
    (event: CompoundClusterSplitEvent) => {
      setCompoundClusters((current) => current.filter((c) => c.id !== event.clusterId));
      const baseRecord: FractureRecord = lastStructuralImpact.current
        ? { ...lastStructuralImpact.current, structural: true }
        : {
            tool: "wrecking-ball",
            point: event.members[0]?.worldPosition ?? [0, 2, 0],
            direction: [0, -1, 0],
            impactId: Math.floor(performance.now()),
            structural: true,
          };
      const spawned: Array<{ id: string; part: BuildingPartSpec; record: FractureRecord }> = [];
      // The caller reserves sufficient room before splitting. Preserve every
      // member rather than deleting the pieces that do not fit a top-N cutoff.
      for (const m of event.members) {
        const eul = new Euler().setFromQuaternion(
          new Quaternion(
            m.worldQuaternion[0],
            m.worldQuaternion[1],
            m.worldQuaternion[2],
            m.worldQuaternion[3],
          ),
        );
        spawned.push({
          id: `${event.clusterId}:split:${m.part.id}`,
          part: {
            ...m.part,
            id: `${event.clusterId}:split:${m.part.id}`,
            position: m.worldPosition,
            rotation: [eul.x, eul.y, eul.z],
          },
          record: { ...baseRecord, gravityFirst: true,
            inheritedLinearVelocity: m.linearVelocity,
            inheritedAngularVelocity: m.angularVelocity },
        });
      }
      if (spawned.length > 0) {
        setDetachedChunks((current) => [...current, ...spawned]);
      }
    },
    [detail],
  );

  const handleCompoundHazardUpdate = useCallback(
    (id: string, x: number, z: number, radius: number) => {
      debrisHazards.current.set(id, { id, x, z, radius });
    },
    [debrisHazards],
  );

  const handleCompoundHazardRemove = useCallback(
    (id: string) => {
      debrisHazards.current.delete(id);
    },
    [debrisHazards],
  );

  const renderCompoundMember = useCallback(
    (part: BuildingPartSpec) => (
      <mesh castShadow receiveShadow scale={part.scale} raycast={() => {}}>
        <PartGeometry part={part} />
        <PartMaterial part={part} />
      </mesh>
    ),
    [],
  );

  // Only opaque intact Industrial fracture surfaces are batchable. Glass
  // retains independent transparent sorting, and the original roof stays intact.
  const staticFractureIds = useMemo(() => advancedStructure
    ? parts.filter(part => (authoredMachiya || part.kind !== "roof") && part.material !== "glass" &&
      part.shape !== "glass" && localFracture.hasPart(part.id)).map(part => part.id)
    : [], [scene.id, parts, localFracture]);
  const staticFractureSet = useMemo(() => new Set(staticFractureIds), [staticFractureIds]);
  const staticExcludedIds = useMemo(() => {
    const excluded = new Set<string>();
    for (const id of staticFractureIds) {
      if (fractures[id] || localRevisions[id] !== undefined ||
          (localFracture.hasPart(id) && !localFracture.isPartPristine(id)) ||
          compoundOwnedIds.current.has(id) || collapseHandoffMode.current.has(id)) excluded.add(id);
    }
    return excluded;
  }, [staticFractureIds, fractures, localRevisions, compoundClusters, localFracture]);

  return (
    <>
      {staticFractureIds.length > 0 && (
        <StaticIntactFractureBatches system={localFracture} partIds={staticFractureIds}
          excludedIds={staticExcludedIds} onTarget={dispatchTarget} onHover={setHoveredPartId} />
      )}
      {/* Highlight what is actually under the pointer, not a stale last hit. */}
      <SurvivingSelectionOutline
        system={localFracture}
        partId={hoveredPartId}
        revision={hoveredPartId ? (localRevisions[hoveredPartId] ?? 0) : 0}
        failed={hoveredPartId ? Boolean(fractures[hoveredPartId]) : false}
        fallbackPart={parts.find(part => part.id === hoveredPartId)}
      />
      {scene.id === "industrial" && (
        <IndustrialHeroDetails parts={parts} fractures={fractures} />
      )}
      {authoredCivic && <CivicHeroAccents parts={parts} fractures={fractures} revisions={localRevisions} />}
      {authoredMetro && <MetroHeroAccents parts={parts} fractures={fractures} revisions={localRevisions} />}
      {scene.id === "village" && (
        <MachiyaHeroAccents parts={parts} fractures={fractures} revisions={localRevisions}
          quality={detail === "low" ? "low" : detail === "high" ? "high" : "medium"} />
      )}
      {scene.id === "homestead" && (
        <RuralHeroAccents parts={parts} fractures={fractures} revisions={localRevisions}
          quality={detail === "low" ? "low" : detail === "high" ? "high" : "medium"} />
      )}
      {parts.map((part) => {
        const fracture = fractures[part.id];
        const handoff = collapseHandoffMode.current.get(part.id);
        if (handoff?.mode === "compound" || compoundOwnedIds.current.has(part.id)) {
          return null;
        }
        if (fracture?.structural && handoff?.mode === "rigid" && localFracture.hasPart(part.id)) {
          return (
            <StructuralDebris
              key={`${part.id}:structural`}
              part={handoff.rigidPart ?? part}
              record={fracture}
              debrisHazards={debrisHazards}
              detail={detail}
              onBodyActiveChange={handleBodyActiveChange}
            />
          );
        }
        if (advancedStructure && fracture && handoff?.mode === "pool") return null;
        // Keep the original intact roof renderer/material; switch to the
        // fracture grid only after actual roof damage.
        const intactIndustrialRoof = scene.id === "industrial" && part.kind === "roof" &&
          !fracture && localRevisions[part.id] === undefined;
        return localFracture.hasPart(part.id) && !intactIndustrialRoof ? (
          <FracturePartMesh
            key={part.id}
            system={localFracture}
            partId={part.id}
            revision={localFracture.getPartRevision(part.id)}
            selectable={!fracture}
            renderMesh={!staticFractureSet.has(part.id) || staticExcludedIds.has(part.id)}
            onTarget={dispatchTarget}
            onHover={setHoveredPartId}
          />
        ) : (
          <BuildingPart
            key={part.id}
            part={part}
            fracture={fracture}
            onTarget={dispatchTarget}
            onHover={setHoveredPartId}
            debrisHazards={debrisHazards}
            detail={detail}
            scarred={visiblyCracked.has(part.id)}
          />
        );
      })}
      {compoundClusters.map((spec) => (
        <CompoundClusterBody
          key={spec.id}
          spec={spec}
          renderMember={renderCompoundMember}
          onSecondaryImpact={handleCompoundSecondaryImpact}
          onSplitCluster={handleCompoundSplit}
          canSplitCluster={canSplitCompound}
          onBodyActiveChange={handleBodyActiveChange}
          onHazardUpdate={handleCompoundHazardUpdate}
          onHazardRemove={handleCompoundHazardRemove}
        />
      ))}
      {detachedChunks.map((chunk) => (
        <StructuralDebris
          key={chunk.id}
          part={chunk.part}
          record={chunk.record}
          debrisHazards={debrisHazards}
          detail={detail}
          onBodyActiveChange={handleBodyActiveChange}
        />
      ))}
      <LiveIntegration
        structuralEngine={structuralReliability?.engine}
        failedIds={failedPartIds}
        muted={soundMuted}
        parts={parts}
        system={localFracture}
        playbackRate={playbackRate}
        quality={detail}
        activeCompoundClusters={compoundClusters.length}
        getPendingScheduledReleases={() => simScheduler.current.pendingCount}
        onEfficiencyTierChange={onEfficiencyTierChange}
        onRevision={publishLocalRevision}
        suppressRevisionRef={suppressLiveRevisionRef}
        onRelease={ids=>setFractures(current=>{const next={...current};for(const id of ids)next[id]={tool,point:target.point,direction:[0,-1,0],impactId:pulse,structural:true};return next;})}/>
      <FractureDebrisLayer pool={localFracture.debrisPool} hazards={debrisHazards} playbackRate={playbackRate}
        onSecondaryImpact={advancedStructure ? handleCompoundSecondaryImpact : undefined} />
    </>
  );
}
const surfaceMaterialCache = new Map<string, MeshStandardMaterial>();

function getCachedSurfaceMaterial(
  category: string,
  color: string,
  roughness: number,
  metalness: number,
  texKind: EnvSurfaceTextureKind,
  extra?: {
    opacity?: number;
    transparent?: boolean;
    polygonOffset?: boolean;
  },
): MeshStandardMaterial {
  const key = `${category}|${color}|${roughness}|${metalness}|${texKind}|${extra?.opacity ?? 1}|${extra?.polygonOffset ? 1 : 0}`;
  let mat = surfaceMaterialCache.get(key);
  if (!mat) {
    mat = new MeshStandardMaterial({
      color,
      map: envSurfaceTexture(texKind),
      roughness,
      metalness,
      ...(extra?.transparent ? { transparent: true, opacity: extra.opacity ?? 1 } : {}),
      ...(extra?.polygonOffset
        ? {
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }
        : {}),
    });
    surfaceMaterialCache.set(key, mat);
  }
  return mat;
}

const legacyCurbMaterial = getCachedSurfaceMaterial("curb", "#c3c0b6", 0.87, 0, "curbStone");
const legacyPaintMaterial = getCachedSurfaceMaterial("paint", "#ddd7c6", 0.94, 0, "roadPaint", {
  polygonOffset: true,
});
const legacyRailSteelMaterial = new MeshStandardMaterial({
  color: "#4f5455",
  metalness: 0.75,
  roughness: 0.42,
});
const legacySleeperMaterial = getCachedSurfaceMaterial("sleeper", "#ffffff", 0.92, 0, "timberSleeper");

const SHARED_UNIT_PLANE = (() => {
  const geom = new PlaneGeometry(1, 1);
  geom.rotateX(-Math.PI / 2);
  return geom;
})();
const SHARED_SLEEPER_BOX = new BoxGeometry(0.13, 0.08, 2);
const surfaceInstanceTransform = new Object3D();
const surfaceInstanceColor = new Color();

function createWorldScaledBoxGeometry(
  w: number,
  h: number,
  d: number,
  tileSizeM: number,
  rotateTopUv = false,
): BoxGeometry {
  const geom = new BoxGeometry(w, h, d);
  const uv = geom.attributes.uv;
  if (!uv) return geom;
  const inv = 1 / Math.max(0.25, tileSizeM);
  const faceDims: readonly [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let face = 0; face < 6; face++) {
    const [fw, fh] = faceDims[face];
    const base = face * 4;
    const swapTop = rotateTopUv && (face === 2 || face === 3);
    for (let k = 0; k < 4; k++) {
      const idx = base + k;
      const u = uv.getX(idx);
      const v = uv.getY(idx);
      if (swapTop) {
        uv.setXY(idx, v * fh * inv, u * fw * inv);
      } else {
        uv.setXY(idx, u * fw * inv, v * fh * inv);
      }
    }
  }
  uv.needsUpdate = true;
  return geom;
}

function InstancedRoadDashes({
  offsets,
  horizontal,
}: {
  offsets: readonly number[];
  horizontal: boolean;
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const sx = horizontal ? 1.25 : 0.075;
    const sz = horizontal ? 0.075 : 1.25;
    for (let i = 0; i < offsets.length; i++) {
      const t = offsets[i];
      surfaceInstanceTransform.position.set(horizontal ? t : 0, 0.022, horizontal ? 0 : t);
      surfaceInstanceTransform.rotation.set(0, 0, 0);
      surfaceInstanceTransform.scale.set(sx, 1, sz);
      surfaceInstanceTransform.updateMatrix();
      mesh.setMatrixAt(i, surfaceInstanceTransform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [offsets, horizontal]);
  if (offsets.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[SHARED_UNIT_PLANE, legacyPaintMaterial, offsets.length]}
      receiveShadow
      raycast={() => {}}
      frustumCulled
    />
  );
}

function InstancedCrosswalkStripes({
  horizontal,
  roadWidth,
}: {
  horizontal: boolean;
  roadWidth: number;
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const stripeLen = roadWidth * 0.72;
    const sx = horizontal ? 0.18 : stripeLen;
    const sz = horizontal ? stripeLen : 0.18;
    for (let i = 0; i < 6; i++) {
      const stripe = (i - 2.5) * 0.32;
      surfaceInstanceTransform.position.set(horizontal ? stripe : 0, 0.025, horizontal ? 0 : stripe);
      surfaceInstanceTransform.rotation.set(0, 0, 0);
      surfaceInstanceTransform.scale.set(sx, 1, sz);
      surfaceInstanceTransform.updateMatrix();
      mesh.setMatrixAt(i, surfaceInstanceTransform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [horizontal, roadWidth]);
  return (
    <instancedMesh
      ref={ref}
      args={[SHARED_UNIT_PLANE, legacyPaintMaterial, 6]}
      receiveShadow
      raycast={() => {}}
      frustumCulled
    />
  );
}

function InstancedRailSleepers({ railLength }: { railLength: number }) {
  const count = Math.max(2, Math.ceil(railLength / 1.05));
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const tones = ["#6d6052", "#63574a", "#756758", "#5c5145"];
    for (let i = 0; i < count; i++) {
      surfaceInstanceTransform.position.set(-railLength / 2 + i * 1.05, 0.035, 0);
      surfaceInstanceTransform.rotation.set(0, 0, 0);
      surfaceInstanceTransform.scale.set(1, 1, 1);
      surfaceInstanceTransform.updateMatrix();
      mesh.setMatrixAt(i, surfaceInstanceTransform.matrix);
      mesh.setColorAt(i, surfaceInstanceColor.set(tones[i % tones.length]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [railLength, count]);
  return (
    <instancedMesh
      ref={ref}
      args={[SHARED_SLEEPER_BOX, legacySleeperMaterial, count]}
      receiveShadow
      raycast={() => {}}
      frustumCulled
    />
  );
}

function ClippedCurbSegment({
  length,
  horizontal,
  position,
}: {
  length: number;
  horizontal: boolean;
  position: Vec3;
}) {
  const geom = useMemo(
    () =>
      createWorldScaledBoxGeometry(
        horizontal ? length : 0.2,
        0.14,
        horizontal ? 0.2 : length,
        2.4,
      ),
    [horizontal, length],
  );
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <mesh
      geometry={geom}
      material={legacyCurbMaterial}
      castShadow
      receiveShadow
      position={position}
      raycast={() => {}}
    />
  );
}

const sharedPowerWireMaterial = new MeshStandardMaterial({
  color: "#1e2329",
  roughness: 0.86,
  metalness: 0.18,
});

function buildConnectedPowerLinesGeometry(
  props: readonly EnvironmentProp[],
): BufferGeometry | null {
  const poles = props.filter(
    (p) => p.kind === "utility-pole" && p.id.startsWith("village-"),
  );
  if (poles.length < 2) return null;

  // Group poles into rows by their Z coordinate (rounded to nearest 0.5m)
  const rows = new Map<number, EnvironmentProp[]>();
  for (const pole of poles) {
    const key = Math.round(pole.position[2] * 2);
    const list = rows.get(key) ?? [];
    list.push(pole);
    rows.set(key, list);
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  const insulatorOffsetsZ = [-0.46, 0, 0.46];
  const segments = 6;
  const radius = 0.022;
  // 4-sided cable cross-section (vertical + horizontal diamond)
  const ringDirs: readonly [number, number][] = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ];

  const emitWireSpan = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ) => {
    const spanLen = Math.hypot(x1 - x0, z1 - z0);
    const sag = Math.min(0.42, spanLen * 0.026);
    const baseVertex = vertexOffset;

    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t - 4 * sag * t * (1 - t);
      const cz = z0 + (z1 - z0) * t;

      for (const [ny, nz] of ringDirs) {
        positions.push(cx, cy + ny * radius, cz + nz * radius);
        normals.push(0, ny, nz);
        vertexOffset += 1;
      }
    }

    for (let s = 0; s < segments; s++) {
      const r0 = baseVertex + s * 4;
      const r1 = r0 + 4;
      for (let k = 0; k < 4; k++) {
        const kn = (k + 1) % 4;
        indices.push(r0 + k, r1 + k, r1 + kn);
        indices.push(r0 + k, r1 + kn, r0 + kn);
      }
    }
  };

  for (const row of rows.values()) {
    row.sort((a, b) => a.position[0] - b.position[0]);
    for (let i = 0; i < row.length - 1; i++) {
      const a = row[i];
      const b = row[i + 1];
      const dx = Math.abs(b.position[0] - a.position[0]);
      if (dx < 1 || dx > 28) continue;
      const ya = a.position[1] + a.scale[1] * 0.82 + 0.125;
      const yb = b.position[1] + b.scale[1] * 0.82 + 0.125;
      for (const dz of insulatorOffsetsZ) {
        emitWireSpan(
          a.position[0],
          ya,
          a.position[2] + dz,
          b.position[0],
          yb,
          b.position[2] + dz,
        );
      }
    }
  }

  if (!positions.length) return null;
  const geom = new BufferGeometry();
  geom.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geom.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function ConnectedPowerLines({
  props,
}: {
  props: readonly EnvironmentProp[];
}) {
  const geom = useMemo(() => buildConnectedPowerLinesGeometry(props), [props]);
  useEffect(() => () => geom?.dispose(), [geom]);
  if (!geom) return null;
  return (
    <mesh
      name="village-connected-power-lines"
      geometry={geom}
      material={sharedPowerWireMaterial}
      castShadow={false}
      receiveShadow={false}
      raycast={() => {}}
    />
  );
}

function Surface({
  surface,
  surfaces = [],
  showCrosswalk = true,
  showMarkings = true,
}: {
  surface: EnvironmentSurface;
  surfaces?: readonly EnvironmentSurface[];
  showCrosswalk?: boolean;
  showMarkings?: boolean;
}) {
  const horizontal = surface.scale[0] >= surface.scale[2];
  const roadLength = horizontal ? surface.scale[0] : surface.scale[2];
  const roadWidth = horizontal ? surface.scale[2] : surface.scale[0];

  const tileSizeM =
    surface.kind === "road"
      ? 4.2
      : surface.kind === "plaza"
        ? 3.2
        : surface.kind === "rail"
          ? 2.2
          : surface.kind === "water"
            ? 4.5
            : surface.id.startsWith("village-")
              ? 2.4
              : 3.0;
  const texKind: EnvSurfaceTextureKind =
    surface.kind === "road"
      ? "asphalt"
      : surface.kind === "plaza"
        ? "plazaStone"
        : surface.kind === "rail"
          ? "railBallast"
          : surface.kind === "water"
            ? "waterSurface"
            : surface.id.startsWith("village-")
              ? "paver"
              : "sidewalkConcrete";

  const rotateRoadUv =
    horizontal &&
    (surface.kind === "road" || surface.kind === "path" || surface.kind === "rail");
  const surfaceGeom = useMemo(
    () =>
      createWorldScaledBoxGeometry(
        surface.scale[0],
        surface.scale[1],
        surface.scale[2],
        tileSizeM,
        rotateRoadUv,
      ),
    [surface.scale, tileSizeM, rotateRoadUv],
  );
  useEffect(() => () => surfaceGeom.dispose(), [surfaceGeom]);

  const surfaceMat = getCachedSurfaceMaterial(
    surface.kind,
    surface.color,
    surface.kind === "water" ? 0.14 : surface.kind === "plaza" ? 0.89 : 0.92,
    surface.kind === "water" ? 0.16 : 0,
    texKind,
    surface.kind === "water" ? { transparent: true, opacity: 0.75 } : undefined,
  );

  const dashOffsets = useMemo(
    () =>
      showMarkings && surface.kind === "road"
        ? computeRoadDashOffsets(surface, surfaces)
        : [],
    [showMarkings, surface, surfaces],
  );
  const leftCurbs = useMemo(
    () =>
      showCrosswalk && surface.kind === "road"
        ? clipRoadSegmentsAtIntersections(surface, -1, surfaces)
        : [],
    [showCrosswalk, surface, surfaces],
  );
  const rightCurbs = useMemo(
    () =>
      showCrosswalk && surface.kind === "road"
        ? clipRoadSegmentsAtIntersections(surface, 1, surfaces)
        : [],
    [showCrosswalk, surface, surfaces],
  );

  return (
    <group position={surface.position} rotation={[0, surface.rotation, 0]}>
      <mesh
        geometry={surfaceGeom}
        material={surfaceMat}
        receiveShadow
        position={[0, -surface.scale[1] / 2, 0]}
      />

      {surface.kind === "road" && (
        <>
          {showMarkings && (
            <InstancedRoadDashes offsets={dashOffsets} horizontal={horizontal} />
          )}

          {showCrosswalk &&
            [
              { side: -1 as const, segs: leftCurbs },
              { side: 1 as const, segs: rightCurbs },
            ].flatMap(({ side, segs }) =>
              segs.map((seg, idx) => {
                const segLen = seg.end - seg.start;
                const midAlong = (seg.start + seg.end) / 2;
                const perp = side * (roadWidth / 2 + 0.12);
                const pos: Vec3 = horizontal
                  ? [midAlong, 0.07, perp]
                  : [perp, 0.07, midAlong];
                return (
                  <ClippedCurbSegment
                    key={`${surface.id}-curb-${side}-${idx}`}
                    length={segLen}
                    horizontal={horizontal}
                    position={pos}
                  />
                );
              }),
            )}

          {showMarkings && showCrosswalk && roadLength > 14 && (
            <InstancedCrosswalkStripes horizontal={horizontal} roadWidth={roadWidth} />
          )}
        </>
      )}

      {surface.kind === "rail" && (
        <>
          {[-0.62, 0.62].map((z) => (
            <mesh
              key={z}
              position={[0, 0.07, z]}
              material={legacyRailSteelMaterial}
              raycast={() => {}}
            >
              <boxGeometry args={[surface.scale[0], 0.1, 0.09]} />
            </mesh>
          ))}
          <InstancedRailSleepers railLength={surface.scale[0]} />
        </>
      )}
    </group>
  );
}
/**
 * Crossings sit at actual road junctions, replacing the original
 * zebra stripes inexplicably painted halfway along each street.
 */
function IndustrialStreetMarkings({
  surfaces,
}: {
  surfaces: EnvironmentSurface[];
}) {
  const crossings = useMemo(() => {
    const roads = surfaces.filter((road) => road.kind === "road");
    const eastWest = roads.filter((road) => road.scale[0] > road.scale[2]);
    const northSouth = roads.filter((road) => road.scale[0] < road.scale[2]);
    return eastWest.flatMap((horizontal) =>
      northSouth.flatMap((vertical) => {
        const x = vertical.position[0];
        const z = horizontal.position[2];
        const connected =
          Math.abs(x - horizontal.position[0]) < horizontal.scale[0] / 2 &&
          Math.abs(z - vertical.position[2]) < vertical.scale[2] / 2;
        return connected
          ? [{
              id: `${horizontal.id}-${vertical.id}`,
              x,
              z,
              width: horizontal.scale[2],
            }]
          : [];
      }),
    );
  }, [surfaces]);
  return (
    <group>
      {crossings.map((crossing) => (
        <group key={crossing.id}>
          {Array.from({ length: 6 }, (_, index) => (
            <mesh
              key={index}
              geometry={SHARED_UNIT_PLANE}
              material={legacyPaintMaterial}
              receiveShadow
              raycast={() => {}}
              scale={[0.29, 1, crossing.width * 0.77]}
              position={[
                crossing.x + 3.1 + (index - 2.5) * 0.48,
                0.103,
                crossing.z,
              ]}
            />
          ))}
        </group>
      ))}
    </group>
  );
}

function Wheel({ position }: { position: Vec3 }) {
  return (
    <mesh position={position} rotation={[Math.PI / 2, 0, 0]} castShadow>
      <cylinderGeometry args={[0.27, 0.27, 0.18, 10]} />
      <meshStandardMaterial color="#24292c" roughness={0.86} />
    </mesh>
  );
}


/**
 * Miniature-diorama architectural kit for the INDUSTRIAL preset only.
 * The background buildings are not physics actors, so these small facade,
 * rooftop and pipe meshes are decorative and do not affect rig placement.
 */
/**
 * Façade parts are in building-local coordinates. Every surface detail has
 * a wall contact or a rooftop plinth; the previous standalone study scattered
 * free-floating volumes instead.
 */
function IndustrialArchitectureDetails({
  width,
  height,
  depth,
  floors,
  bays,
  variant = 0,
}: {
  width: number;
  height: number;
  depth: number;
  floors: number;
  bays: number;
  variant?: number;
}) {
  const plaster = industrialSurface("plaster");
  const metal = industrialSurface("metal");
  const brick = industrialSurface("brick");
  const sideBays = Math.max(2, Math.min(4, Math.floor(depth / 1.65)));
  const frontZ = depth / 2;
  const sill = "#dfc5a8";
  const shopHeight = Math.min(2.65, height / floors * 1.17);
  const doorBay = Math.floor(bays / 2);
  const doorX = -width * 0.4 + (doorBay / Math.max(1, bays - 1)) * width * 0.8;
  const winW = Math.min(0.72, width / (bays + 1));
  const winH = Math.min(0.72, height / (floors + 1));

  return (
    <group>
      {/* Continuous roof waterproofing, parapet walls and their coping. */}
      <mesh castShadow receiveShadow position={[0, height + 0.33, 0]}>
        <boxGeometry args={[width * 0.95, 0.12, depth * 0.95]} />
        <meshStandardMaterial color="#a46d56" map={metal} roughness={0.86} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={`parapet-${side}`}>
          <mesh castShadow receiveShadow position={[side * width * 0.49, height + 0.51, 0]}>
            <boxGeometry args={[0.15, 0.36, depth * 1.03]} />
            <meshStandardMaterial color={sill} map={plaster} roughness={0.94} />
          </mesh>
          <mesh castShadow receiveShadow position={[0, height + 0.51, side * depth * 0.49]}>
            <boxGeometry args={[width * 1.03, 0.36, 0.15]} />
            <meshStandardMaterial color={sill} map={plaster} roughness={0.94} />
          </mesh>
          <mesh position={[side * width * 0.49, height + 0.72, 0]}>
            <boxGeometry args={[0.23, 0.065, depth * 1.06]} />
            <meshStandardMaterial color="#e7cdb1" roughness={0.91} />
          </mesh>
          <mesh position={[0, height + 0.72, side * depth * 0.49]}>
            <boxGeometry args={[width * 1.06, 0.065, 0.23]} />
            <meshStandardMaterial color="#e7cdb1" roughness={0.91} />
          </mesh>
        </group>
      ))}

      {/* Actual window recesses: masonry lintel, deep side jambs and sills. */}
      {Array.from({ length: floors }, (_, floor) =>
        Array.from({ length: bays }, (__, bay) => {
          if (floor === 0 && bay === doorBay) return null;
          const x = -width * 0.4 + (bay / Math.max(1, bays - 1)) * width * 0.8;
          const y = ((floor + 0.62) / floors) * height;
          return (
            <group key={`trim-${floor}-${bay}`} position={[x, y, frontZ + 0.10]}>
              {[-1, 1].map((side) => (
                <mesh key={`jamb-${side}`} castShadow position={[side * (winW / 2 + 0.075), 0, 0]}>
                  <boxGeometry args={[0.09, winH + 0.22, 0.16]} />
                  <meshStandardMaterial color={sill} roughness={0.94} />
                </mesh>
              ))}
              <mesh castShadow position={[0, winH / 2 + 0.095, 0]}>
                <boxGeometry args={[winW + 0.22, 0.11, 0.19]} />
                <meshStandardMaterial color="#d7b69a" map={plaster} roughness={0.9} />
              </mesh>
              <mesh castShadow position={[0, -winH / 2 - 0.065, 0.08]}>
                <boxGeometry args={[winW + 0.28, 0.105, 0.31]} />
                <meshStandardMaterial color="#e4cbb2" roughness={0.94} />
              </mesh>
              <mesh position={[0, 0, 0.035]}>
                <boxGeometry args={[0.055, winH, 0.045]} />
                <meshStandardMaterial color="#806e5f" roughness={0.82} />
              </mesh>
            </group>
          );
        }),
      )}

      {/* Ground-floor shop bays and awnings, each cantilever supported by wall brackets. */}
      {Array.from({ length: bays }, (_, bay) => {
        const x = -width * 0.4 + (bay / Math.max(1, bays - 1)) * width * 0.8;
        const awningWidth = Math.min(1.18, width / (bays + 0.12));
        const isDoor = bay === doorBay;
        return (
          <group key={`storefront-${bay}`}>
            {isDoor ? (
              <>
                <mesh castShadow receiveShadow position={[x, shopHeight / 2, frontZ + 0.095]}>
                  <boxGeometry args={[0.90, shopHeight * 0.84, 0.13]} />
                  <meshStandardMaterial color="#5e5047" roughness={0.78} />
                </mesh>
                <mesh position={[x + 0.28, shopHeight * 0.51, frontZ + 0.176]}>
                  <sphereGeometry args={[0.065, 8, 6]} />
                  <meshStandardMaterial color="#c49f64" metalness={0.6} roughness={0.35} />
                </mesh>
                <mesh castShadow receiveShadow position={[x, 0.12, frontZ + 0.43]}>
                  <boxGeometry args={[1.30, 0.24, 0.83]} />
                  <meshStandardMaterial color="#b6a99a" roughness={0.96} />
                </mesh>
              </>
            ) : (
              <mesh position={[x, shopHeight * 0.44, frontZ + 0.07]}>
                <boxGeometry args={[awningWidth * 0.80, shopHeight * 0.64, 0.11]} />
                <meshStandardMaterial color="#53676a" metalness={0.08} roughness={0.4} />
              </mesh>
            )}
            <mesh castShadow receiveShadow
              position={[x, shopHeight + 0.05, frontZ + 0.36]}
              rotation={[-0.18, 0, 0]}>
              <boxGeometry args={[awningWidth, 0.09, 0.8]} />
              <meshStandardMaterial
                color={bay % 2 ? "#b96a52" : "#d28b69"}
                map={metal}
                roughness={0.88}
              />
            </mesh>
            <mesh position={[x, shopHeight - 0.10, frontZ + 0.75]}>
              <boxGeometry args={[awningWidth, 0.12, 0.06]} />
              <meshStandardMaterial color="#e7bda1" roughness={0.86} />
            </mesh>
            {[-1, 1].map((side) => (
              <mesh key={`brace-${side}`}
                position={[x + side * (awningWidth * 0.41), shopHeight - 0.32, frontZ + 0.34]}
                rotation={[Math.PI / 5, 0, 0]}>
                <boxGeometry args={[0.045, 0.74, 0.052]} />
                <meshStandardMaterial color="#756d64" metalness={0.48} roughness={0.63} />
              </mesh>
            ))}
          </group>
        );
      })}

      {/* Floor bands and downspout firmly attached to the front wall. */}
      {Array.from({ length: floors - 1 }, (_, index) => (
        <mesh key={`band-${index}`} castShadow
          position={[0, ((index + 1) / floors) * height, frontZ + 0.10]}>
          <boxGeometry args={[width * 1.01, 0.105, 0.2]} />
          <meshStandardMaterial color="#d6b493" map={plaster} roughness={0.93} />
        </mesh>
      ))}
      <mesh castShadow position={[width * 0.445, height / 2, frontZ + 0.16]}>
        <cylinderGeometry args={[0.052, 0.052, height, 8]} />
        <meshStandardMaterial color="#77766f" metalness={0.55} roughness={0.56} />
      </mesh>
      {[0.18, 0.46, 0.74].map((level) => (
        <mesh key={`downspout-bracket-${level}`}
          position={[width * 0.445, height * level, frontZ + 0.145]}>
          <boxGeometry args={[0.22, 0.065, 0.18]} />
          <meshStandardMaterial color="#afa99c" metalness={0.48} roughness={0.65} />
        </mesh>
      ))}

      {/* Side elevation windows get both frames and a wall-contact reveal. */}
      {[-1, 1].map((side) => (
        <group key={`side-elevation-${side}`}>
          {Array.from({ length: floors }, (_, floor) =>
            Array.from({ length: sideBays }, (__, bay) => {
              const z = -depth * 0.36 + (bay / Math.max(1, sideBays - 1)) * depth * 0.72;
              const y = ((floor + 0.62) / floors) * height;
              return (
                <group key={`${floor}-${bay}`} position={[side * (width / 2 + 0.063), y, z]}>
                  <mesh castShadow receiveShadow>
                    <boxGeometry args={[0.08, winH, 0.59]} />
                    <meshStandardMaterial color="#536b70" metalness={0.06} roughness={0.43} />
                  </mesh>
                  <mesh castShadow position={[side * 0.09, -winH / 2 - 0.07, 0]}>
                    <boxGeometry args={[0.19, 0.10, 0.76]} />
                    <meshStandardMaterial color={sill} roughness={0.91} />
                  </mesh>
                  {[-1, 1].map((edge) => (
                    <mesh key={edge} position={[side * 0.05, 0, edge * 0.34]}>
                      <boxGeometry args={[0.16, winH + 0.13, 0.075]} />
                      <meshStandardMaterial color="#cfb49b" roughness={0.93} />
                    </mesh>
                  ))}
                </group>
              );
            }),
          )}
        </group>
      ))}

      {/* A bolted emergency staircase on the side, with brackets touching wall.
          Platforms are connected by ladder uprights rather than floating boxes. */}
      {variant % 2 === 0 && [0.35, 0.56, 0.77].map((ratio, index) => (
        <group key={`escape-${index}`}>
          <mesh castShadow position={[width / 2 + 0.38, height * ratio, -depth * 0.12]}>
            <boxGeometry args={[0.76, 0.10, 1.45]} />
            <meshStandardMaterial color="#5c625f" map={metal} metalness={0.43} roughness={0.69} />
          </mesh>
          {[-0.49, 0.49].map((zOffset) => (
            <group key={zOffset}>
              <mesh castShadow position={[width / 2 + 0.40, height * ratio + 0.37, -depth * 0.12 + zOffset]}>
                <boxGeometry args={[0.06, 0.74, 0.06]} />
                <meshStandardMaterial color="#606768" metalness={0.51} roughness={0.66} />
              </mesh>
              <mesh castShadow
                position={[width / 2 + 0.21, height * ratio - 0.23, -depth * 0.12 + zOffset]}
                rotation={[0, 0, -0.57]}>
                <boxGeometry args={[0.055, 0.60, 0.055]} />
                <meshStandardMaterial color="#656a68" metalness={0.52} roughness={0.66} />
              </mesh>
            </group>
          ))}
          <mesh position={[width / 2 + 0.4, height * ratio + 0.73, -depth * 0.12]}>
            <boxGeometry args={[0.06, 0.065, 1.04]} />
            <meshStandardMaterial color="#686d68" metalness={0.45} roughness={0.68} />
          </mesh>
        </group>
      ))}

      {variant % 2 === 0 && (
        <group>
          {/* Continuous ladder between landings, fixed to the steel platforms. */}
          {[-0.18, 0.18].map((side) => (
            <mesh key={side} castShadow
              position={[width / 2 + 0.78, height * 0.56, -depth * 0.12 + side]}>
              <boxGeometry args={[0.055, height * 0.43, 0.055]} />
              <meshStandardMaterial color="#606968" metalness={0.53} roughness={0.64} />
            </mesh>
          ))}
          {Array.from({ length: 9 }, (_, i) => (
            <mesh key={i} position={[
              width / 2 + 0.78,
              height * (0.35 + (i / 8) * 0.42),
              -depth * 0.12,
            ]}>
              <boxGeometry args={[0.055, 0.047, 0.40]} />
              <meshStandardMaterial color="#858c85" metalness={0.52} roughness={0.62} />
            </mesh>
          ))}
        </group>
      )}

      {/* Rooftop machine pads, duct and vent stack with flashing touching roof. */}
      {variant % 3 !== 0 && (<group>
      <mesh castShadow receiveShadow position={[width * 0.18, height + 0.46, -depth * 0.13]}>
        <boxGeometry args={[1.45, 0.21, 1.22]} />
        <meshStandardMaterial color="#b6aca0" roughness={0.96} />
      </mesh>
      <mesh castShadow receiveShadow position={[width * 0.18, height + 0.82, -depth * 0.13]}>
        <boxGeometry args={[1.02, 0.54, 0.86]} />
        <meshStandardMaterial color="#858d88" map={metal} metalness={0.34} roughness={0.68} />
      </mesh>
      {[-0.22, 0.02, 0.26].map((offset) => (
        <mesh key={offset} position={[width * 0.18 + offset, height + 0.85, -depth * 0.13 + 0.45]}>
          <boxGeometry args={[0.07, 0.36, 0.035]} />
          <meshStandardMaterial color="#545d5a" metalness={0.4} roughness={0.6} />
        </mesh>
      ))}
      </group>)}
      {variant % 2 === 0 && (<group>
      <mesh castShadow receiveShadow position={[-width * 0.28, height + 0.43, -depth * 0.24]}>
        <boxGeometry args={[0.95, 0.18, 0.90]} />
        <meshStandardMaterial color="#8c8177" map={brick} roughness={0.91} />
      </mesh>
      <mesh castShadow position={[-width * 0.28, height + 1.15, -depth * 0.24]}>
        <cylinderGeometry args={[0.23, 0.30, 1.37, 12]} />
        <meshStandardMaterial color="#ab775f" map={brick} roughness={0.91} />
      </mesh>
      <mesh castShadow position={[-width * 0.28, height + 1.85, -depth * 0.24]}>
        <cylinderGeometry args={[0.33, 0.32, 0.13, 12]} />
        <meshStandardMaterial color="#666d6c" metalness={0.45} roughness={0.64} />
      </mesh>
      </group>)}
      <mesh castShadow position={[width * 0.18, height + 0.52, depth * 0.20]}>
        <boxGeometry args={[1.55, 0.22, 0.19]} />
        <meshStandardMaterial color="#757d78" map={metal} metalness={0.44} roughness={0.7} />
      </mesh>
    </group>
  );
}

/**
 * V3: lightweight background industrial façade. One material/instanced mesh
 * per repeated window style instead of hundreds of unique meshes and
 * individual shadow-casting brackets on every supporting building.
 */
function ArchitectureBuilding({ prop }: { prop: EnvironmentProp }) {
  const [width, height, depth] = prop.scale;
  const style = prop.style ?? "farm";
  const gabled = style === "farm" || style === "machiya";
  const glass = style === "metro";
  const floorCount = Math.max(2, Math.min(6, Math.round(height / (style === "industrial" ? 2.35 : 1.45))));
  const bayCount = Math.max(2, Math.min(5, Math.round(width / 1.5)));
  const trim =
    style === "industrial"
      ? "#a78067"
      : style === "machiya"
        ? "#3f3831"
        : style === "civic"
          ? "#d1cbc0"
          : glass
            ? "#586b71"
            : "#756a5f";

  return (
    <group>
      <mesh castShadow receiveShadow position={[0, height / 2, 0]}>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial
          color={prop.color}
          map={style === "industrial"
            ? industrialSurface(Number(prop.id.match(/\d+$/)?.[0] ?? 0) % 3 === 0 ? "brick" : "plaster")
            : null}
          metalness={glass ? 0.18 : style === "industrial" ? 0.05 : 0.01}
          roughness={glass ? 0.58 : style === "industrial" ? 0.9 : 0.86}
        />
      </mesh>

      {gabled ? (
        <>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              castShadow
              position={[0, height + depth * 0.22, side * depth * 0.28]}
              rotation={[side * 0.58, 0, 0]}
            >
              <boxGeometry args={[width * 1.08, 0.16, depth * 0.72]} />
              <meshStandardMaterial
                color={style === "machiya" ? "#414341" : "#676a67"}
                roughness={0.92}
              />
            </mesh>
          ))}
          {Array.from({ length: bayCount + 1 }, (_, index) => {
            const x = -width / 2 + (index / bayCount) * width;
            return (
              <mesh key={x} position={[x, height * 0.5, depth / 2 + 0.03]}>
                <boxGeometry args={[0.08, height, 0.08]} />
                <meshStandardMaterial color={trim} roughness={0.88} />
              </mesh>
            );
          })}
          {[0.34, 0.68].map((level) => (
            <mesh key={level} position={[0, height * level, depth / 2 + 0.035]}>
              <boxGeometry args={[width, 0.08, 0.08]} />
              <meshStandardMaterial color={trim} roughness={0.88} />
            </mesh>
          ))}
        </>
      ) : (
        <>
          <mesh castShadow position={[0, height + 0.14, 0]}>
            <boxGeometry args={[width * 1.04, 0.28, depth * 1.04]} />
            <meshStandardMaterial color={style === "industrial" ? "#b59780" : trim}
              map={style === "industrial" ? industrialSurface("metal") : null}
              roughness={0.78} />
          </mesh>
          {style === "civic" &&
            Array.from({ length: 5 }, (_, index) => (
              <mesh
                key={index}
                castShadow
                position={[
                  -width * 0.38 + index * width * 0.19,
                  height * 0.38,
                  depth / 2 + 0.26,
                ]}
              >
                <cylinderGeometry
                  args={[width * 0.035, width * 0.045, height * 0.72, 12]}
                />
                <meshStandardMaterial color="#d7d2c8" roughness={0.82} />
              </mesh>
            ))}
        </>
      )}

      {Array.from({ length: floorCount }, (_, floor) =>
        Array.from({ length: bayCount }, (__, bay) => {
          if (style === "industrial" && floor === 0 && bay === Math.floor(bayCount / 2)) return null;
          const x =
            -width * 0.4 + (bay / Math.max(1, bayCount - 1)) * width * 0.8;
          const y = ((floor + 0.62) / floorCount) * height;
          const windowColor =
            style === "machiya"
              ? "#d7d2bf"
              : style === "farm"
                ? "#80969a"
                : style === "industrial"
                  ? "#53666b"
                  : style === "civic"
                    ? "#78949a"
                    : "#82adba";
          return (
            <mesh key={`${floor}-${bay}`} position={[x, y, depth / 2 + 0.045]}>
              <boxGeometry
                args={[
                  Math.min(0.72, width / (bayCount + 1)),
                  Math.min(0.72, height / (floorCount + 1)),
                  0.05,
                ]}
              />
              {glass ? (
                <meshPhysicalMaterial
                  color={windowColor}
                  metalness={0.26}
                  opacity={0.82}
                  roughness={0.2}
                  transparent
                />
              ) : (
                <meshStandardMaterial
                  color={windowColor}
                  emissive={style === "machiya" ? "#4d493c" : "#1d3035"}
                  emissiveIntensity={style === "machiya" ? 0.04 : 0.08}
                  metalness={0.03}
                  roughness={style === "machiya" ? 0.72 : 0.38}
                />
              )}
            </mesh>
          );
        }),
      )}

      {style === "industrial" && (
        <IndustrialArchitectureDetails
          width={width}
          height={height}
          depth={depth}
          floors={floorCount}
          bays={bayCount}
          variant={Number(prop.id.match(/\d+$/)?.[0] ?? 0) % 4}
        />
      )}
      {(style === "industrial" || glass) &&
        Array.from({ length: floorCount }, (_, index) => (
          <mesh
            key={index}
            position={[
              0,
              ((index + 1) / floorCount) * height,
              depth / 2 + 0.02,
            ]}
          >
            <boxGeometry args={[width * 1.01, 0.075, 0.075]} />
            <meshStandardMaterial color={trim} metalness={glass ? 0.4 : 0.08} />
          </mesh>
        ))}
    </group>
  );
}

function PropModel({ prop, time }: { prop: EnvironmentProp; time: number }) {
  const [width, height, depth] = prop.scale;
  const walking = prop.path ? Math.sin(time * prop.path.speed * 8) * 0.08 : 0;

  switch (prop.kind) {
    case "building":
      return prop.style === "industrial"
        ? <IndustrialDistrictFacade prop={prop} />
        : prop.style === "machiya"
          ? <MachiyaBackgroundBuilding prop={prop} />
          : prop.style === "farm"
            ? <RuralBackgroundBuilding prop={prop} />
            : <ArchitectureBuilding prop={prop} />;
    case "tree":
      return (
        <group>
          <mesh castShadow position={[0, height * 0.34, 0]}>
            <cylinderGeometry
              args={[width * 0.12, width * 0.18, height * 0.68, 8]}
            />
            <meshStandardMaterial color="#72604a" roughness={1} />
          </mesh>
          <mesh
            castShadow
            position={[0, height * 0.82, 0]}
            scale={[width, height * 0.48, depth]}
          >
            <icosahedronGeometry args={[0.62, 1]} />
            <meshStandardMaterial color={prop.color} roughness={0.96} />
          </mesh>
        </group>
      );
    case "lamp":
      return (
        <group>
          <mesh castShadow position={[0, height / 2, 0]}>
            <cylinderGeometry args={[0.045, 0.07, height, 8]} />
            <meshStandardMaterial color="#4d5558" metalness={0.62} />
          </mesh>
          <mesh position={[0, height, 0]}>
            <sphereGeometry args={[width * 0.22, 10, 8]} />
            <meshStandardMaterial
              color="#fff1bf"
              emissive="#ffd980"
              emissiveIntensity={1.6}
            />
          </mesh>
        </group>
      );
    case "field":
      return (
        <group>
          <mesh receiveShadow position={[0, 0.03, 0]}>
            <boxGeometry args={[width, 0.06, depth]} />
            <meshStandardMaterial color={prop.color} roughness={1} />
          </mesh>
          {Array.from({ length: 7 }, (_, index) => (
            <mesh
              key={index}
              position={[-width / 2 + (index + 1) * (width / 8), height / 2, 0]}
            >
              <boxGeometry args={[0.08, height, depth * 0.9]} />
              <meshStandardMaterial color="#8d9d56" roughness={1} />
            </mesh>
          ))}
        </group>
      );
    case "vehicle":
      return <VehicleAssetModel
        id={prop.id}
        dimensions={prop.scale}
        color={prop.color}
      />;
    case "pedestrian":
      return (
        <group position={[0, walking, 0]}>
          <mesh castShadow position={[0, height * 0.88, 0]}>
            <sphereGeometry args={[width * 0.19, 10, 8]} />
            <meshStandardMaterial color="#c89e7b" />
          </mesh>
          <mesh castShadow position={[0, height * 0.53, 0]}>
            <capsuleGeometry args={[width * 0.2, height * 0.34, 5, 8]} />
            <meshStandardMaterial color={prop.color} roughness={0.84} />
          </mesh>
          {[-1, 1].map((side) => (
            <group key={side} rotation={[side * walking * 2.5, 0, 0]}>
              <mesh position={[side * width * 0.12, height * 0.18, 0]}>
                <boxGeometry args={[width * 0.1, height * 0.34, width * 0.1]} />
                <meshStandardMaterial color="#41484d" />
              </mesh>
            </group>
          ))}
        </group>
      );
    case "animal":
      return (
        <group position={[0, Math.abs(walking) * 0.6, 0]}>
          <mesh
            castShadow
            position={[0, height * 0.54, 0]}
            scale={[width, height * 0.55, depth]}
          >
            <sphereGeometry args={[0.5, 10, 7]} />
            <meshStandardMaterial color={prop.color} roughness={0.96} />
          </mesh>
          <mesh castShadow position={[width * 0.52, height * 0.64, 0]}>
            <sphereGeometry args={[height * 0.22, 9, 7]} />
            <meshStandardMaterial color={prop.color} roughness={0.96} />
          </mesh>
          {[-0.28, 0.28].flatMap((x) =>
            [-0.27, 0.27].map((z) => (
              <mesh
                key={`${x}-${z}`}
                position={[width * x, height * 0.22, depth * z]}
              >
                <cylinderGeometry args={[0.045, 0.055, height * 0.42, 7]} />
                <meshStandardMaterial color="#6c5c4a" />
              </mesh>
            )),
          )}
        </group>
      );
    case "market":
      return (
        <group>
          {[-0.44, 0.44].flatMap((x) =>
            [-0.42, 0.42].map((z) => (
              <mesh
                key={`${x}-${z}`}
                position={[width * x, height / 2, depth * z]}
              >
                <cylinderGeometry args={[0.035, 0.035, height, 7]} />
                <meshStandardMaterial color="#5f5145" />
              </mesh>
            )),
          )}
          <mesh
            castShadow
            position={[0, height, 0]}
            rotation={[0, 0, Math.PI / 16]}
          >
            <boxGeometry args={[width, 0.09, depth]} />
            <meshStandardMaterial color={prop.color} side={DoubleSide} />
          </mesh>
          <mesh position={[0, height * 0.42, 0]}>
            <boxGeometry args={[width * 0.72, height * 0.16, depth * 0.72]} />
            <meshStandardMaterial color="#a67d4b" />
          </mesh>
        </group>
      );
    case "tank":
      return (
        <group>
          <mesh castShadow position={[0, height / 2, 0]}>
            <cylinderGeometry args={[width / 2, width / 2, height, 18]} />
            <meshStandardMaterial
              color={prop.color}
              metalness={0.36}
              roughness={0.46}
            />
          </mesh>
          <mesh
            castShadow
            position={[0, height, 0]}
            scale={[width, width * 0.35, depth]}
          >
            <sphereGeometry args={[0.5, 16, 8]} />
            <meshStandardMaterial
              color={prop.color}
              metalness={0.36}
              roughness={0.46}
            />
          </mesh>
        </group>
      );
    case "stack":
      return (
        <group>
          <mesh castShadow position={[0, height / 2, 0]}>
            <cylinderGeometry args={[width * 0.34, width * 0.5, height, 16]} />
            <meshStandardMaterial color={prop.color} roughness={0.78} />
          </mesh>
          {[0.28, 0.58, 0.82].map((level) => (
            <mesh key={level} position={[0, height * level, 0]}>
              <torusGeometry args={[width * 0.4, 0.055, 6, 16]} />
              <meshStandardMaterial color="#d4d0c7" />
            </mesh>
          ))}
        </group>
      );
    case "fence":
      return (
        <group>
          {[-0.5, 0, 0.5].map((x) => (
            <mesh key={x} position={[width * x, height / 2, 0]}>
              <boxGeometry args={[0.08, height, 0.08]} />
              <meshStandardMaterial color={prop.color} />
            </mesh>
          ))}
          {[0.34, 0.72].map((level) => (
            <mesh key={level} position={[0, height * level, 0]}>
              <boxGeometry args={[width, 0.08, 0.08]} />
              <meshStandardMaterial color={prop.color} />
            </mesh>
          ))}
        </group>
      );
    case "bench":
      return (
        <group>
          <mesh castShadow position={[0, height * 0.46, 0]}>
            <boxGeometry args={[width, 0.12, depth]} />
            <meshStandardMaterial color={prop.color} />
          </mesh>
          <mesh
            castShadow
            position={[0, height * 0.78, -depth * 0.36]}
            rotation={[-0.12, 0, 0]}
          >
            <boxGeometry args={[width, height * 0.5, 0.1]} />
            <meshStandardMaterial color={prop.color} />
          </mesh>
          {[-0.36, 0.36].map((x) => (
            <mesh key={x} position={[width * x, height * 0.2, 0]}>
              <boxGeometry args={[0.09, height * 0.4, 0.09]} />
              <meshStandardMaterial color="#41484c" metalness={0.4} />
            </mesh>
          ))}
        </group>
      );
    case "fountain":
      return (
        <group>
          <mesh receiveShadow position={[0, height * 0.12, 0]}>
            <cylinderGeometry
              args={[width / 2, width / 2, height * 0.24, 24]}
            />
            <meshStandardMaterial color={prop.color} roughness={0.8} />
          </mesh>
          <mesh position={[0, height * 0.26, 0]}>
            <cylinderGeometry args={[width * 0.4, width * 0.4, 0.04, 24]} />
            <meshStandardMaterial color="#83b6c1" transparent opacity={0.66} />
          </mesh>
          <mesh position={[0, height * 0.62, 0]}>
            <cylinderGeometry
              args={[width * 0.08, width * 0.13, height * 0.75, 12]}
            />
            <meshStandardMaterial color={prop.color} />
          </mesh>
        </group>
      );
    case "train":
      return (
        <group position={[0, height * 0.4, 0]}>
          <mesh castShadow position={[0, height * 0.32, 0]}>
            <boxGeometry args={[width, height * 0.65, depth]} />
            <meshStandardMaterial
              color={prop.color}
              metalness={0.26}
              roughness={0.42}
            />
          </mesh>
          {[-0.28, -0.08, 0.12, 0.32].map((x) => (
            <mesh
              key={x}
              position={[width * x, height * 0.48, depth / 2 + 0.015]}
            >
              <boxGeometry args={[width * 0.13, height * 0.2, 0.03]} />
              <meshStandardMaterial
                color="#83a0a9"
                emissive="#27444d"
                emissiveIntensity={0.2}
              />
            </mesh>
          ))}
          {[-0.36, 0, 0.36].flatMap((x) =>
            [-0.46, 0.46].map((z) => (
              <Wheel
                key={`${x}-${z}`}
                position={[width * x, -height * 0.24, depth * z]}
              />
            )),
          )}
        </group>
      );
    case "crate":
      return (
        <group position={[0, height / 2, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[width, height, depth]} />
            <meshStandardMaterial color={prop.color} roughness={0.94} />
          </mesh>
          {[Math.PI / 4, -Math.PI / 4].map((angle) => (
            <mesh
              key={angle}
              position={[0, 0, depth / 2 + 0.015]}
              rotation={[0, 0, angle]}
            >
              <boxGeometry args={[width * 1.2, 0.07, 0.035]} />
              <meshStandardMaterial color="#6e5135" />
            </mesh>
          ))}
        </group>
      );
    case "utility-pole": {
      const connectedPole = prop.id.startsWith("village-");
      return (
        <group>
          <mesh castShadow position={[0, height / 2, 0]}>
            <cylinderGeometry args={[0.09, 0.14, height, 9]} />
            <meshStandardMaterial color={prop.color} roughness={0.92} />
          </mesh>
          <mesh castShadow position={[0, height * 0.82, 0]}>
            <boxGeometry args={connectedPole ? [0.1, 0.1, 1.32] : [1.25, 0.1, 0.1]} />
            <meshStandardMaterial color="#4c4640" roughness={0.9} />
          </mesh>
          {connectedPole ? (
            [-0.46, 0, 0.46].map((z) => (
              <mesh key={z} position={[0, height * 0.82 + 0.085, z]}>
                <cylinderGeometry args={[0.036, 0.044, 0.11, 7]} />
                <meshStandardMaterial color="#d4cfc4" roughness={0.55} />
              </mesh>
            ))
          ) : (
            [-0.3, 0, 0.3].map((z) => (
              <mesh
                key={z}
                position={[0, height * (0.82 - Math.abs(z) * 0.08), z]}
                rotation={[0, 0, Math.PI / 2]}
              >
                <cylinderGeometry args={[0.018, 0.018, width, 6]} />
                <meshStandardMaterial
                  color="#596164"
                  metalness={0.38}
                  opacity={0.58}
                  transparent
                />
              </mesh>
            ))
          )}
        </group>
      );
    }
    case "mountain":
      return (
        <mesh
          receiveShadow
          position={[0, height * 0.28, 0]}
          rotation={[0, prop.rotation + 0.2, -0.04]}
          scale={[width * 0.62, height * 0.72, depth * 0.72]}
        >
          <icosahedronGeometry args={[0.72, 1]} />
          <meshStandardMaterial color={prop.color} roughness={1} />
        </mesh>
      );
    case "fire-escape":
      return (
        <group>
          {[0.25, 0.5, 0.75].map((level, index) => (
            <group key={level} position={[0, height * level, 0]}>
              <mesh castShadow>
                <boxGeometry args={[width, 0.1, depth]} />
                <meshStandardMaterial color={prop.color} metalness={0.62} />
              </mesh>
              {[-1, 1].map((side) => (
                <mesh key={side} position={[side * width * 0.46, 0.36, 0]}>
                  <boxGeometry args={[0.06, 0.72, depth]} />
                  <meshStandardMaterial color={prop.color} metalness={0.62} />
                </mesh>
              ))}
              {index < 2 && (
                <mesh
                  position={[0, height * 0.12, depth * 0.15]}
                  rotation={[0, 0, index % 2 ? -0.6 : 0.6]}
                >
                  <boxGeometry args={[width * 0.82, 0.08, 0.36]} />
                  <meshStandardMaterial color={prop.color} metalness={0.62} />
                </mesh>
              )}
            </group>
          ))}
        </group>
      );
    case "bollard":
      return (
        <group>
          <mesh castShadow position={[0, height / 2, 0]}>
            <cylinderGeometry args={[width * 0.32, width * 0.42, height, 10]} />
            <meshStandardMaterial
              color={prop.color}
              metalness={0.55}
              roughness={0.48}
            />
          </mesh>
          <mesh position={[0, height, 0]}>
            <sphereGeometry args={[width * 0.36, 10, 7]} />
            <meshStandardMaterial color={prop.color} metalness={0.55} />
          </mesh>
        </group>
      );
  }
}

const calloutLines: Record<string, string[]> = {
  vehicle: [
    "Road's blocked!",
    "Honk! Honk!",
    "Now I'm late...",
    "Who parked a wall here?",
    "Seriously?!",
    "I just washed this car!",
  ],
  pedestrian: [
    "Hey, I walk here!",
    "That nearly hit me!",
    "Can't get through!",
    "I should find another way.",
    "Is it safe?!",
    "My commute...",
  ],
  animal: ["?!", "!!"],
  train: ["Track blocked!", "Toot toot!", "Delays ahead..."],
};
// Each complaint pops in, holds, then fades; after a few they give up.
const CALLOUT_CYCLE = 3.2;
const CALLOUT_COUNT = 3;

function calloutOpacity(talking: number) {
  const line = Math.floor(talking / CALLOUT_CYCLE);
  if (talking < 0 || line >= CALLOUT_COUNT) return 0;
  const t = talking - line * CALLOUT_CYCLE;
  if (t < 0.25) return t / 0.25;
  return MathUtils.clamp(1 - (t - 2.2) / 0.8, 0, 1);
}

// Speech bubbles are rendered as DOM over the canvas, after GPU bloom.
// They remain anchored to actors without becoming bright post-process sprites.
type LocalDemolitionNotice = {
  serial: number; type: "dust" | "collapse"; position: Vec3;
  radius: number; severity: number; at: number;
};
type LocalDemolitionFeedback = {
  clock: number; serial: number; dust?: LocalDemolitionNotice; collapse?: LocalDemolitionNotice;
};

function AnimatedEnvironmentProp({
  prop,
  motionIndex,
  motionCount,
  motionOrigin,
  route,
  dangerActive,
  impactPoint,
  footprint,
  debrisHazards,
  movers,
  playbackRate,
  demolitionFeedback,
}: {
  prop: EnvironmentProp;
  motionIndex: number;
  motionCount: number;
  motionOrigin: number;
  route: string;
  dangerActive: boolean;
  impactPoint: Vec3;
  footprint: { minX: number; maxX: number; minZ: number; maxZ: number };
  debrisHazards: DebrisHazardRegistry;
  movers: MoverRegistry;
  playbackRate: number;
  demolitionFeedback: MutableRefObject<LocalDemolitionFeedback>;
}) {
  const group = useRef<Group>(null);
  const start = useRef(performance.now() / 1000);
  // Simulation time for this actor, so the time scale and pause apply to
  // traffic and pedestrians as they do to the physics.
  const motionTime = useRef(0);
  // Route progress only advances while the way ahead is clear.
  const travel = useRef(0);
  const last = useRef<{ x: number; z: number } | null>(null);
  const heldFor = useRef(0);
  const directionSeed = useMemo(() => numberHash(prop.id)(), [prop.id]);
  const lines = prop.path ? calloutLines[prop.kind] : undefined;
  const firstLine = Math.floor(directionSeed * (lines?.length ?? 0));
  const callout = useRef<HTMLDivElement | null>(null);
  const { gl } = useThree();
  useEffect(() => {
    if (!lines) return;
    const host = gl.domElement.parentElement;
    if (!host) return;
    const bubble = document.createElement("div");
    bubble.textContent = lines[firstLine];
    Object.assign(bubble.style, {
      position: "absolute", display: "none", pointerEvents: "none",
      transform: "translate(-50%, -115%)", padding: "7px 12px",
      borderRadius: "20px", whiteSpace: "nowrap",
      font: "600 12px system-ui, sans-serif",
      color: "#253139", background: "rgba(252,251,246,.94)",
      boxShadow: "0 2px 12px rgba(20,26,32,.17)", zIndex: "15",
    });
    host.appendChild(bubble);
    callout.current = bubble;
    return () => {
      bubble.remove();
      if (callout.current === bubble) callout.current = null;
    };
  }, [gl, lines, firstLine]);
  const calloutWorld = useMemo(() => new Vector3(), []);
  const calloutScreen = useMemo(() => new Vector3(), []);
  const calloutFrames = useRef(0);
  const shown = useRef(0);
  const saying = useRef(0);
  const reaction = useRef(0);
  const localSpeech = useRef({ serial: 0, until: -Infinity, cooldown: -Infinity });

  const phaseSeed = useMemo(
    () =>
      ((motionIndex +
        (prop.path?.direction === -1 ? 0.65 : 0) +
        directionSeed * 0.05) /
        Math.max(1, motionCount)) %
      1,
    [directionSeed, motionCount, motionIndex, prop.path?.direction],
  );

  useFrame(({ camera }, delta) => {
    if (!group.current) return;
    // Static props only animate their one-time entrance, not forever.
    if (!prop.path && performance.now() / 1000 - start.current - prop.delay > 0.9) {
      group.current.scale.setScalar(1);
      group.current.position.set(prop.position[0], 0, prop.position[2]);
      group.current.rotation.y = prop.rotation;
      return;
    }
    const step = delta * playbackRate;
    motionTime.current += step;
    const nextTravel = travel.current + step;
    const now = performance.now() / 1000;
    const entrance = MathUtils.clamp(
      (now - start.current - prop.delay) / 0.72,
      0,
      1,
    );
    const eased = 1 - Math.pow(1 - entrance, 3);
    const reactionTarget = dangerActive ? 1 : 0;
    reaction.current = MathUtils.lerp(
      reaction.current,
      reactionTarget,
      Math.min(1, step * (dangerActive ? 2.1 : 3.4)),
    );

    let edgeScale = 1;
    group.current.position.set(
      prop.position[0],
      prop.kind === "train" ? prop.position[1] : 0,
      prop.position[2],
    );
    group.current.rotation.y = prop.rotation;

    if (prop.path && entrance >= 1) {
      const pose = computeContinuousAgentPose({
        kind: prop.kind,
        axis: prop.path.axis,
        direction: prop.path.direction,
        origin: motionOrigin,
        basePosition: prop.position,
        distance: prop.path.distance,
        speed: prop.path.speed,
        travelTime: nextTravel,
        phaseSeed,
      });
      group.current.position.x = pose.x;
      group.current.position.z = pose.z;
      group.current.rotation.y = pose.yaw;
      edgeScale = pose.edgeScale;
    }
    group.current.scale.setScalar(Math.max(eased * edgeScale, 0.001));

    const reactsToDanger =
      prop.kind === "vehicle" ||
      prop.kind === "pedestrian" ||
      prop.kind === "animal";
    if (reactsToDanger && reaction.current > 0.001) {
      const dx = group.current.position.x - impactPoint[0];
      const dz = group.current.position.z - impactPoint[2];
      const fallback: 1 | -1 = directionSeed > 0.5 ? 1 : -1;
      const length = Math.hypot(dx, dz);
      const awayX = length > 0.3 ? dx / length : fallback;
      const awayZ = length > 0.3 ? dz / length : -fallback;

      if (prop.kind === "vehicle" && prop.path) {
        const axisDelta =
          prop.path.axis === "x"
            ? group.current.position.x - impactPoint[0]
            : group.current.position.z - impactPoint[2];
        const direction =
          Math.abs(axisDelta) > 0.25 ? Math.sign(axisDelta) : fallback;
        const evacuation = direction * 5.8 * reaction.current;
        if (prop.path.axis === "x") {
          group.current.position.x += evacuation;
          group.current.rotation.y = direction > 0 ? 0 : Math.PI;
        } else {
          group.current.position.z += evacuation;
          group.current.rotation.y = direction > 0 ? -Math.PI / 2 : Math.PI / 2;
        }
      } else if (prop.kind === "pedestrian" && prop.path) {
        const retreated = computeCorridorRetreat({
          x: group.current.position.x,
          z: group.current.position.z,
          origin: motionOrigin,
          baseX: prop.position[0],
          baseZ: prop.position[2],
          axis: prop.path.axis,
          distance: prop.path.distance,
          impactPoint,
          reaction: reaction.current,
          fallbackSign: fallback,
        });
        group.current.position.x = retreated.x;
        group.current.position.z = retreated.z;
        group.current.rotation.y = retreated.yaw;
      } else {
        const evacuation =
          (prop.kind === "pedestrian" ? 4.4 : 3.8) * reaction.current;
        group.current.position.x += awayX * evacuation;
        group.current.position.z += awayZ * evacuation;
        group.current.rotation.y = Math.atan2(awayX, awayZ);
      }
    }

    if (
      reactsToDanger &&
      group.current.position.x > footprint.minX &&
      group.current.position.x < footprint.maxX &&
      group.current.position.z > footprint.minZ &&
      group.current.position.z < footprint.maxZ
    ) {
      if (prop.path?.axis === "z") {
        const leftDistance = group.current.position.x - footprint.minX;
        const rightDistance = footprint.maxX - group.current.position.x;
        group.current.position.x =
          leftDistance < rightDistance ? footprint.minX : footprint.maxX;
      } else {
        const backDistance = group.current.position.z - footprint.minZ;
        const frontDistance = footprint.maxZ - group.current.position.z;
        group.current.position.z =
          backDistance < frontDistance ? footprint.minZ : footprint.maxZ;
      }
    }

    if (
      (prop.kind === "pedestrian" || prop.kind === "animal") &&
      debrisHazards.current.size > 0
    ) {
      const steered = steerAroundDebris(
        {
          x: group.current.position.x,
          z: group.current.position.z,
        },
        debrisHazards.current.values(),
        prop.path?.axis,
        directionSeed,
        prop.kind === "pedestrian" ? 0.3 : 0.42,
      );
      group.current.position.x = steered.x;
      group.current.position.z = steered.z;
    }

    // V3 block-face pedestrians never leave their sidewalk corridor,
    // including during panic and debris avoidance. Their paths terminate
    // before junctions; road crossing is never faked by an offset.
    if (prop.id.startsWith("industrial-sidewalk-walker") && prop.path) {
      const length = Math.max(0, prop.path.distance - 0.1);
      if (prop.path.axis === "x") {
        group.current.position.x = MathUtils.clamp(
          group.current.position.x,
          prop.position[0] - length,
          prop.position[0] + length,
        );
        group.current.position.z = prop.position[2];
      } else {
        group.current.position.z = MathUtils.clamp(
          group.current.position.z,
          prop.position[2] - length,
          prop.position[2] + length,
        );
        group.current.position.x = prop.position[0];
      }
    }

    // Wait at rubble or behind the actor ahead instead of walking through.
    let held = false;
    // Only the actor facing the rubble complains, not the queue behind it.
    let facesRubble = false;
    const rides = prop.kind === "vehicle" || prop.kind === "train";
    if ((reactsToDanger || rides) && prop.path && entrance >= 1) {
      const to = { x: group.current.position.x, z: group.current.position.z };
      const from = last.current;
      const radius = rides
        ? prop.scale[0] / 2 + 0.1
        : prop.kind === "pedestrian"
          ? 0.3
          : 0.42;
      const halfWidth = rides ? prop.scale[2] / 2 : radius;
      // A jump this long is the wrap back to the route start, not a move.
      if (from && Math.hypot(to.x - from.x, to.z - from.z) < 1.5) {
        // Traffic also yields to people; people don't wait for traffic, so
        // two actors can never wait on each other.
        const queue = [...movers.current.values()].filter(
          (mover) =>
            (mover.route === route && mover.id !== prop.id) ||
            (rides && (mover.kind === "pedestrian" || mover.kind === "animal")),
        );
        facesRubble = blockedAhead(
          from,
          to,
          debrisHazards.current.values(),
          radius,
          halfWidth,
        );
        held = facesRubble || blockedAhead(from, to, queue, radius, halfWidth);
      }
      if (held && from) {
        group.current.position.x = from.x;
        group.current.position.z = from.z;
      } else {
        travel.current = nextTravel;
        last.current = to;
      }
      movers.current.set(prop.id, {
        id: prop.id,
        x: group.current.position.x,
        z: group.current.position.z,
        radius,
        route,
        kind: prop.kind,
      });
    } else {
      travel.current = nextTravel;
    }

    if (
      (prop.kind === "pedestrian" || prop.kind === "animal") &&
      entrance >= 1 &&
      !held
    ) {
      const pace = dangerActive ? 9 : 5;
      group.current.position.y =
        Math.abs(Math.sin(motionTime.current * pace + prop.delay)) * 0.045;
    }

    if (prop.id.startsWith("industrial-sidewalk-walker") && entrance >= 1) {
      group.current.position.y += 0.18;
    }

    // Progress and opacity are computed in simulation time; the DOM speech
    // bubble is composited after bloom so words remain crisp.
    if (callout.current && lines && step > 0) {
      const feed = demolitionFeedback.current, speech = localSpeech.current;
      if (prop.kind === "pedestrian") {
        // Strictly couple contextual callouts to actual emitted dust/collapse
        // notices within radius and freshness window.
        const resolved = resolvePedestrianDialogueEvent({
          agentPosition: [
            group.current.position.x,
            group.current.position.y,
            group.current.position.z,
          ],
          agentSeed: directionSeed,
          clock: feed.clock,
          state: speech,
          collapse: feed.collapse,
          dust: feed.dust,
        });
        if (resolved.triggered && resolved.line) {
          speech.serial = resolved.nextState.serial;
          speech.until = resolved.nextState.until;
          speech.cooldown = resolved.nextState.cooldown;
          callout.current.textContent = resolved.line;
          saying.current = -1;
        }
      }
      if (feed.clock < speech.until) {
        shown.current = Math.min(1, (speech.until - feed.clock) * 2.5);
        heldFor.current = 0;
      } else {
        heldFor.current = facesRubble ? heldFor.current + step : 0;
        const talking = heldFor.current - (0.6 + directionSeed * 1.2);
        shown.current = facesRubble
          ? calloutOpacity(talking)
          : Math.max(0, shown.current - step * 2);
        const line = Math.floor(Math.max(0, talking) / CALLOUT_CYCLE);
        if (facesRubble && line !== saying.current) {
          saying.current = line;
          callout.current.textContent = lines[(firstLine + line) % lines.length];
        }
      }
      callout.current.style.opacity = String(shown.current);
      callout.current.style.display = shown.current > 0.01 ? "block" : "none";
    }
    // Project into the actual canvas bounds; cheap 12-Hz DOM position update.
    if (callout.current && shown.current > 0.01 && (++calloutFrames.current % 5) === 0) {
      group.current.updateWorldMatrix(true, false);
      calloutWorld.set(0, prop.scale[1] + 0.3, 0);
      group.current.localToWorld(calloutWorld);
      calloutScreen.copy(calloutWorld).project(camera);
      if (calloutScreen.z >= 1) {
        callout.current.style.display = "none";
      } else {
        const x = gl.domElement.offsetLeft + (calloutScreen.x * 0.5 + 0.5) * gl.domElement.clientWidth;
        const y = gl.domElement.offsetTop + (-calloutScreen.y * 0.5 + 0.5) * gl.domElement.clientHeight;
        callout.current.style.left = `${x}px`;
        callout.current.style.top = `${y}px`;
      }
    }
  });

  useEffect(() => {
    const registry = movers.current;
    return () => {
      registry.delete(prop.id);
    };
  }, [movers, prop.id]);

  return (
    <group ref={group} rotation={[0, prop.rotation, 0]}>
      <PropModel prop={prop} time={performance.now() / 1000} />

    </group>
  );
}

function Environment({
  scene,
  darkMode = false,
  dangerActive,
  impactPoint,
  debrisHazards,
  playbackRate, impactToken, resetToken = 0, agentsQuality, layoutOverride, partsOverride, showIndustrialMarkings = true,
  hideIndustrialRoads = false,
  industrialRoadClippingPlanes,
  onCurrentRoadStats,
}: {
  scene: ScenePreset;
  darkMode?: boolean;
  dangerActive: boolean;
  impactPoint: Vec3;
  debrisHazards: DebrisHazardRegistry;
  playbackRate: number;
  impactToken: number; resetToken?: number; agentsQuality: "low" | "medium" | "high" | "ultra";
  layoutOverride?: EnvironmentLayout; partsOverride?: readonly BuildingPartSpec[]; showIndustrialMarkings?: boolean;
  hideIndustrialRoads?: boolean;
  industrialRoadClippingPlanes?: Plane[];
  onCurrentRoadStats?: (stats: { totalTriangles: number; drawCalls: number }) => void;
}) {
  const { gl } = useThree();
  const diagnosticsFrame = useRef(0);
  const layout = useMemo(() => {
    const legacy = layoutOverride ?? createEnvironment(scene);
    return scene.id === "industrial" && showIndustrialMarkings
      ? createM3DCompatibilityLayout(legacy)
      : legacy;
  }, [scene, layoutOverride, showIndustrialMarkings]);
  const ruralParts = useMemo(
    () => partsOverride ?? createBuilding(scene),
    [partsOverride, scene],
  );
  const footprint = useMemo(() => {
    const parts = partsOverride ?? createBuilding(scene);
    return parts.reduce(
      (bounds, part) => ({
        minX: Math.min(
          bounds.minX,
          part.position[0] - part.scale[0] / 2 - 0.65,
        ),
        maxX: Math.max(
          bounds.maxX,
          part.position[0] + part.scale[0] / 2 + 0.65,
        ),
        minZ: Math.min(
          bounds.minZ,
          part.position[2] - part.scale[2] / 2 - 0.65,
        ),
        maxZ: Math.max(
          bounds.maxZ,
          part.position[2] + part.scale[2] / 2 + 0.65,
        ),
      }),
      {
        minX: Number.POSITIVE_INFINITY,
        maxX: Number.NEGATIVE_INFINITY,
        minZ: Number.POSITIVE_INFINITY,
        maxZ: Number.NEGATIVE_INFINITY,
      },
    );
  }, [partsOverride, scene]);
  const motionSlots = useMemo(() => {
    const moving = layout.props.filter((prop) => prop.path);
    const routes = new Map<string, EnvironmentProp[]>();
    moving.forEach((prop) => {
      const path = prop.path!;
      const perpendicular =
        path.axis === "x" ? prop.position[2] : prop.position[0];
      const routeKey = [
        prop.kind,
        path.axis,
        path.direction,
        Math.round(perpendicular * 4) / 4,
        path.distance,
      ].join(":");
      const route = routes.get(routeKey) ?? [];
      route.push(prop);
      routes.set(routeKey, route);
    });
    const byId = new Map<
      string,
      { index: number; count: number; origin: number; route: string }
    >();
    routes.forEach((route, routeKey) => {
      const path = route[0].path!;
      const origin =
        route.reduce(
          (sum, prop) =>
            sum + (path.axis === "x" ? prop.position[0] : prop.position[2]),
          0,
        ) / route.length;
      route.forEach((prop, index) => {
        byId.set(prop.id, {
          index,
          count: route.length,
          origin,
          route: routeKey,
        });
      });
    });
    return byId;
  }, [layout.props]);
  const movers: MoverRegistry = useRef(new Map());
  const demolitionFeedback = useRef<LocalDemolitionFeedback>({ clock: 0, serial: 0 });
  useEffect(() => {
    // Industrial retains its accepted AgentsLayer. The legacy authored-route
    // actors in other stock environments consume the same emitted events.
    demolitionFeedback.current = { clock: demolitionFeedback.current.clock, serial: demolitionFeedback.current.serial };
    if (scene.id === "industrial") return;
    const receive = (event: Event) => {
      const d = (event as CustomEvent).detail as Partial<LocalDemolitionNotice> | undefined;
      if (!d || (d.type !== "dust" && d.type !== "collapse") ||
          !Array.isArray(d.position) || d.position.length !== 3 || !d.position.every(Number.isFinite) ||
          typeof d.radius !== "number" || !Number.isFinite(d.radius) || d.radius <= 0) return;
      const current = demolitionFeedback.current;
      current[d.type] = { serial: ++current.serial, type: d.type,
        position: [...d.position] as Vec3, radius: Math.min(24,d.radius),
        severity: typeof d.severity === "number" ? d.severity : 1, at: current.clock };
    };
    gl.domElement.addEventListener("m3-simulation-event", receive);
    return () => gl.domElement.removeEventListener("m3-simulation-event", receive);
  }, [gl, scene.id, resetToken]);
  useFrame((_,dt) => { if (scene.id !== "industrial") demolitionFeedback.current.clock += Math.min(dt, .1) * Math.max(0, playbackRate); });
  const ruralVisualIds = useMemo(
    () => scene.id === "homestead" ? ruralLegacyVisualIds(layout) : null,
    [layout, scene.id],
  );

  useFrame(() => {
    diagnosticsFrame.current = (diagnosticsFrame.current + 1) % 15;
    if (diagnosticsFrame.current === 0) {
      gl.domElement.dataset.debrisHazards = String(debrisHazards.current.size);
    }
  });

  useEffect(
    () => () => {
      delete gl.domElement.dataset.debrisHazards;
    },
    [gl],
  );

  return (
    <group key={scene.id}>
      {scene.id !== "industrial" && (
        <WorldHorizonKit
          sceneId={scene.id}
          darkMode={darkMode}
          foregroundProps={layout.props}
        />
      )}
      {scene.id === "village" && <ConnectedPowerLines props={layout.props} />}
      {scene.id === "civic" && <CivicLandscapeKit layout={layout} quality={agentsQuality} />}
      {scene.id === "metro" && <MetroDistrict layout={layout} />}
      {scene.id === "village" && <MachiyaStreetKit quality={agentsQuality} props={layout.props} />}
      {scene.id === "homestead" && (
        <RuralLandscapeKit layout={layout} parts={ruralParts}
          seed={scene.seed} quality={agentsQuality} />
      )}

      {scene.id === "industrial" && showIndustrialMarkings && (
        <M3IndustrialCity
          hideRoadSurfaces={hideIndustrialRoads}
          roadClippingPlanes={industrialRoadClippingPlanes}
          onRoadStats={onCurrentRoadStats}
        />
      )}

      {layout.surfaces.filter(surface => !ruralVisualIds?.surfaceIds.has(surface.id)).map((surface) => (
        <Surface
          key={surface.id}
          surface={surface}
          surfaces={layout.surfaces}
          showCrosswalk={scene.id !== "industrial" && scene.id !== "village"}
          showMarkings={scene.id !== "village"}
        />
      ))}
      {scene.id === "industrial" && (
        <IndustrialStreetMarkings surfaces={layout.surfaces} />
      )}
      {scene.id === "industrial" && (
        <AgentsLayer
          organic={showIndustrialMarkings}
          surfaces={layout.surfaces}
          props={layout.props}
          heroFootprint={footprint}
          playbackRate={playbackRate}
          impactToken={impactToken}
          resetToken={resetToken}
          impactPoint={impactPoint}
          debrisHazards={debrisHazards}
          quality={agentsQuality}
        />
      )}
      {layout.props
        .filter((prop) =>
          !ruralVisualIds?.propIds.has(prop.id) &&
          !(scene.id === "village" && prop.kind === "mountain") &&
          (scene.id !== "civic" || !civicUsesCustomProp(prop)) &&
          !(scene.id === "metro" && prop.kind === "building") && (
            scene.id !== "industrial" ||
            (prop.kind !== "vehicle" && prop.kind !== "pedestrian")
          )
        )
        .map((prop) =>
        (() => {
          const slot = motionSlots.get(prop.id) ?? {
            index: 0,
            count: 1,
            origin:
              prop.path?.axis === "z" ? prop.position[2] : prop.position[0],
            route: prop.id,
          };
          return (
            <AnimatedEnvironmentProp
              key={prop.id}
              prop={prop}
              motionIndex={slot.index}
              motionCount={slot.count}
              motionOrigin={slot.origin}
              route={slot.route}
              dangerActive={dangerActive}
              impactPoint={impactPoint}
              footprint={footprint}
              debrisHazards={debrisHazards}
              movers={movers}
              playbackRate={playbackRate}
              demolitionFeedback={demolitionFeedback}
            />
          );
        })(),
      )}
    </group>
  );
}

function TargetMarker({ point }: { point: Vec3 }) {
  const marker = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!marker.current) return;
    const pulse = 1 + Math.sin(clock.elapsedTime * 4.5) * 0.12;
    marker.current.scale.setScalar(pulse);
    marker.current.rotation.z = clock.elapsedTime * 0.35;
  });
  return (
    <group ref={marker} position={point}>
      <mesh>
        <torusGeometry args={[0.34, 0.045, 8, 28]} />
        <meshBasicMaterial color="#ed6c2c" depthTest={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.075, 12, 8]} />
        <meshBasicMaterial color="#fff5e9" depthTest={false} />
      </mesh>
    </group>
  );
}

function HammerActor({
  pulse,
  target,
  playbackRate,
}: {
  pulse: number;
  target: Vec3;
  playbackRate: number;
}) {
  const root = useRef<Group>(null);
  const pivot = useRef<Group>(null);
  const started = useRef(-10);
  const activationYaw = useRef(0);
  const { camera } = useThree();
  const pivotX = 1.05;
  const pivotY = 1.25;
  const length = Math.hypot(pivotX, pivotY);
  const impactAngle = Math.atan2(-pivotX, pivotY);

  useEffect(() => {
    if (pulse <= 0) return;
    const cameraX = camera.position.x - target[0];
    const cameraZ = camera.position.z - target[2];
    activationYaw.current = Math.atan2(-cameraZ, cameraX);
    started.current = performance.now() / 1000;
  }, [camera, pulse, target]);

  useFrame(() => {
    if (!root.current || !pivot.current) return;
    const elapsed = (performance.now() / 1000 - started.current) * playbackRate;
    root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < 1.18;
    root.current.position.set(target[0], target[1], target[2]);
    root.current.rotation.y = activationYaw.current;
    root.current.translateX(0.34);

    let angle = -1.9;
    if (elapsed >= 0 && elapsed < 0.18) {
      angle = MathUtils.lerp(-1.9, -2.22, elapsed / 0.18);
    } else if (elapsed < 0.58) {
      const t = MathUtils.clamp((elapsed - 0.18) / 0.4, 0, 1);
      angle = MathUtils.lerp(-2.22, impactAngle, 1 - Math.pow(1 - t, 3));
    } else if (elapsed < 1.12) {
      const t = MathUtils.clamp((elapsed - 0.58) / 0.54, 0, 1);
      angle = MathUtils.lerp(impactAngle, -1.55, Math.sin(t * Math.PI * 0.5));
    }
    pivot.current.rotation.z = angle;
  });

  return (
    <group ref={root}>
      <group ref={pivot} position={[pivotX, pivotY, 0]}>
        <mesh castShadow position={[0, -length / 2, 0]}>
          <cylinderGeometry args={[0.045, 0.06, length, 12]} />
          <meshStandardMaterial color="#8b6040" roughness={0.78} />
        </mesh>
        <mesh castShadow position={[0, -length, 0]}>
          <boxGeometry args={[0.64, 0.28, 0.34]} />
          <meshStandardMaterial
            color="#3f474b"
            metalness={0.72}
            roughness={0.36}
          />
        </mesh>
        <mesh castShadow position={[0, -length + 0.22, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.18, 12]} />
          <meshStandardMaterial color="#596166" metalness={0.62} />
        </mesh>
      </group>
    </group>
  );
}

function RigBeam({
  from,
  to,
  thickness,
}: {
  from: Vec3;
  to: Vec3;
  thickness: number;
}) {
  const start = new Vector3(...from);
  const end = new Vector3(...to);
  const direction = end.clone().sub(start);
  const length = direction.length();
  const midpoint = start.add(end).multiplyScalar(0.5);
  const quaternion = new Quaternion().setFromUnitVectors(
    new Vector3(0, 1, 0),
    direction.normalize(),
  );
  return (
    <mesh
      castShadow
      position={[midpoint.x, midpoint.y, midpoint.z]}
      quaternion={quaternion}
    >
      <boxGeometry args={[thickness, length, thickness * 0.8]} />
      <meshStandardMaterial color="#bd8d36" metalness={0.34} roughness={0.52} />
    </mesh>
  );
}

function WreckingBallActor({
  pulse,
  target,
  playbackRate,
  scene,
}: {
  pulse: number;
  target: Vec3;
  playbackRate: number;
  scene: ScenePreset;
}) {
  const root = useRef<Group>(null);
  const pivot = useRef<Group>(null);
  const started = useRef(-10);
  const activationYaw = useRef(0);
  const { camera } = useThree();
  const deltaX = 5.8;
  const deltaY = 6.2;
  const ballRadius = 0.82;
  const contactDeltaX = deltaX - ballRadius;
  const length = Math.hypot(contactDeltaX, deltaY);
  const impactAngle = Math.asin(-contactDeltaX / length);

  useEffect(() => {
    if (pulse <= 0) return;
    const cameraX = camera.position.x - target[0];
    const cameraZ = camera.position.z - target[2];
    activationYaw.current = clearRigYaw(
      scene,
      target,
      Math.atan2(-cameraZ, cameraX),
      RIG_FOOTPRINTS.crane,
    );
    started.current = performance.now() / 1000;
  }, [camera, pulse, scene, target]);

  useFrame(() => {
    if (!root.current || !pivot.current) return;
    const elapsed = (performance.now() / 1000 - started.current) * playbackRate;
    root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < 1.42;
    root.current.position.set(target[0], 0, target[2]);
    root.current.rotation.y = activationYaw.current;
    let angle = 0.42;
    if (elapsed >= 0 && elapsed < 0.18) {
      angle = MathUtils.lerp(0.42, 0.58, elapsed / 0.18);
    } else if (elapsed < 0.76) {
      const t = MathUtils.clamp((elapsed - 0.18) / 0.58, 0, 1);
      angle = MathUtils.lerp(0.58, impactAngle, 1 - Math.pow(1 - t, 2.4));
    } else if (elapsed < 1.34) {
      const t = (elapsed - 0.76) / 0.58;
      angle = MathUtils.lerp(impactAngle, 0.12, Math.sin(t * Math.PI * 0.5));
    }
    pivot.current.rotation.z = angle;
  });

  return (
    <group ref={root}>
      <group position={[8.8, 0, 4.1]}>
        {[-0.78, 0.78].map((z) => (
          <mesh key={z} castShadow position={[0, 0.42, z]}>
            <boxGeometry args={[3.5, 0.72, 0.58]} />
            <meshStandardMaterial
              color="#343a3c"
              metalness={0.5}
              roughness={0.62}
            />
          </mesh>
        ))}
        <mesh castShadow position={[0, 1.18, 0]}>
          <boxGeometry args={[2.25, 1.05, 1.55]} />
          <meshStandardMaterial
            color="#b98631"
            metalness={0.26}
            roughness={0.58}
          />
        </mesh>
        <mesh castShadow position={[0.55, 2.05, 0]}>
          <boxGeometry args={[1.08, 0.92, 1.45]} />
          <meshPhysicalMaterial
            color="#66757a"
            metalness={0.26}
            opacity={0.74}
            roughness={0.24}
            transparent
          />
        </mesh>
      </group>
      {/* One straight boom from the cab to the tip; the old two-piece boom
          read as bent. */}
      <RigBeam
        from={[8.45, 1.62, 4.1]}
        to={[deltaX, target[1] + deltaY, 0]}
        thickness={0.56}
      />
      <group ref={pivot} position={[deltaX, target[1] + deltaY, 0]}>
        <mesh castShadow position={[0, -length / 2, 0]}>
          <cylinderGeometry args={[0.045, 0.045, length, 8]} />
          <meshStandardMaterial
            color="#353a3d"
            metalness={0.86}
            roughness={0.3}
          />
        </mesh>
        <mesh castShadow position={[0, -length, 0]}>
          <sphereGeometry args={[0.82, 24, 18]} />
          <meshStandardMaterial
            color="#444b4f"
            metalness={0.8}
            roughness={0.32}
          />
        </mesh>
      </group>
    </group>
  );
}

function DynamiteActor({
  pulse,
  target,
  playbackRate,
}: {
  pulse: number;
  target: Vec3;
  playbackRate: number;
}) {
  const root = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const started = useRef(-10);
  useEffect(() => {
    if (pulse > 0) started.current = performance.now() / 1000;
  }, [pulse]);
  useFrame(() => {
    const elapsed = (performance.now() / 1000 - started.current) * playbackRate;
    if (root.current) {
      root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < 0.92;
      root.current.rotation.z = Math.sin(elapsed * 14) * 0.04;
    }
    if (!ring.current) return;
    const active = elapsed > 0.46 && elapsed < 0.9;
    ring.current.visible = active;
    ring.current.scale.setScalar(active ? 1 + (elapsed - 0.46) * 8 : 1);
  });
  return (
    <group ref={root} position={target}>
      {[-0.18, 0, 0.18].map((x) => (
        <mesh
          key={x}
          castShadow
          position={[x, 0, 0]}
          rotation={[0, 0, 0.08 * x]}
        >
          <cylinderGeometry args={[0.105, 0.105, 0.72, 12]} />
          <meshStandardMaterial color="#b83b2d" roughness={0.72} />
        </mesh>
      ))}
      <mesh ref={ring} visible={false} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.26, 0.08, 8, 22]} />
        <meshBasicMaterial
          color="#ffb24d"
          transparent
          opacity={0.82}
          depthTest={false}
        />
      </mesh>
    </group>
  );
}

function CrusherActor({
  pulse,
  target,
  playbackRate,
  scene,
}: {
  pulse: number;
  target: Vec3;
  playbackRate: number;
  scene: ScenePreset;
}) {
  const root = useRef<Group>(null);
  const carriage = useRef<Group>(null);
  const cutter = useRef<Group>(null);
  const shaft = useRef<Mesh>(null);
  const started = useRef(-10);
  const activationYaw = useRef(0);
  const { camera } = useThree();
  const bodyFront = 4.8;
  const parked = 5.15;
  const contact = 0.64;
  // The cutter disc is 1.22m in radius: keep its centre high enough that a
  // low target never drives it into the ground.
  const cutY = Math.max(target[1], 1.26);
  const mastHeight = Math.max(1.4, cutY + 0.45);

  useEffect(() => {
    if (pulse <= 0) return;
    const cameraX = camera.position.x - target[0];
    const cameraZ = camera.position.z - target[2];
    activationYaw.current = clearRigYaw(
      scene,
      target,
      Math.atan2(-cameraZ, cameraX),
      RIG_FOOTPRINTS.crusher,
    );
    started.current = performance.now() / 1000;
  }, [camera, pulse, scene, target]);

  useFrame((_, delta) => {
    if (!root.current || !carriage.current || !shaft.current) return;
    const elapsed = (performance.now() / 1000 - started.current) * playbackRate;
    root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < 4.25;
    root.current.position.set(target[0], 0, target[2]);
    root.current.rotation.y = activationYaw.current;

    let carriageX = parked;
    if (elapsed >= 0.38 && elapsed < 2.05) {
      const t = MathUtils.clamp((elapsed - 0.38) / 1.67, 0, 1);
      const hydraulicEase = t * t * (3 - 2 * t);
      carriageX = MathUtils.lerp(parked, contact, hydraulicEase);
    } else if (elapsed >= 2.05 && elapsed < 2.78) {
      carriageX = contact + Math.sin(elapsed * 42) * 0.025;
    } else if (elapsed >= 2.78 && elapsed < 4.2) {
      const t = MathUtils.clamp((elapsed - 2.78) / 1.42, 0, 1);
      carriageX = MathUtils.lerp(contact, parked, t * t * (3 - 2 * t));
    }

    carriage.current.position.set(carriageX, cutY, 0);
    const extension = Math.max(0.12, bodyFront - carriageX);
    shaft.current.position.set((bodyFront + carriageX) / 2, cutY, 0);
    shaft.current.scale.x = extension;
    if (cutter.current) {
      const engaged = elapsed >= 0.38 && elapsed < 2.78;
      cutter.current.rotation.x += delta * (engaged ? 7.5 : 0.75);
    }
  });

  return (
    <group ref={root}>
      <group ref={carriage} position={[parked, cutY, 0]}>
        <group ref={cutter}>
          <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[1.22, 1.22, 0.48, 24]} />
            <meshStandardMaterial
              color="#c39a3f"
              metalness={0.58}
              roughness={0.38}
            />
          </mesh>
          {Array.from({ length: 12 }, (_, index) => {
            const angle = (index / 12) * Math.PI * 2;
            return (
              <mesh
                key={index}
                castShadow
                position={[-0.34, Math.cos(angle), Math.sin(angle)]}
                rotation={[0, 0, Math.PI / 2]}
              >
                <coneGeometry args={[0.16, 0.42, 6]} />
                <meshStandardMaterial
                  color="#3b4347"
                  metalness={0.78}
                  roughness={0.3}
                />
              </mesh>
            );
          })}
          <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.34, 0.34, 0.62, 16]} />
            <meshStandardMaterial color="#525b60" metalness={0.72} />
          </mesh>
        </group>
      </group>

      <mesh ref={shaft} castShadow>
        <boxGeometry args={[1, 0.48, 0.48]} />
        <meshStandardMaterial color="#788187" metalness={0.72} />
      </mesh>
      <mesh castShadow position={[bodyFront + 0.16, mastHeight / 2, 0]}>
        <boxGeometry args={[0.5, mastHeight, 1.2]} />
        <meshStandardMaterial color="#b58b35" metalness={0.34} />
      </mesh>

      <group position={[6.35, 1.62, 0]}>
        <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[1.55, 1.72, 3.05, 20]} />
          <meshStandardMaterial
            color="#d0a84c"
            metalness={0.38}
            roughness={0.48}
          />
        </mesh>
        {[-1.15, 1.15].map((z) => (
          <mesh key={z} castShadow position={[0, -1.42, z]}>
            <boxGeometry args={[3.5, 0.42, 0.55]} />
            <meshStandardMaterial
              color="#343b3f"
              metalness={0.62}
              roughness={0.58}
            />
          </mesh>
        ))}
        <mesh castShadow position={[0.55, 1.18, 0]}>
          <boxGeometry args={[1.15, 0.72, 1.18]} />
          <meshStandardMaterial color="#58656a" metalness={0.45} />
        </mesh>
      </group>
    </group>
  );
}
function PlasmaActor({
  pulse,
  target,
  playbackRate,
}: {
  pulse: number;
  target: Vec3;
  playbackRate: number;
}) {
  const root = useRef<Group>(null);
  const emitter = useRef<Group>(null);
  const beam = useRef<Mesh>(null);
  const started = useRef(-10);
  const activationYaw = useRef(0);
  const { camera } = useThree();
  const distance = 7;
  useEffect(() => {
    if (pulse <= 0) return;
    const cameraX = camera.position.x - target[0];
    const cameraZ = camera.position.z - target[2];
    activationYaw.current = Math.atan2(-cameraZ, cameraX);
    started.current = performance.now() / 1000;
  }, [camera, pulse, target]);
  useFrame(() => {
    const elapsed = (performance.now() / 1000 - started.current) * playbackRate;
    const active = elapsed >= 0.12 && elapsed < 0.72;
    if (root.current) {
      root.current.visible = pulse > 0 && elapsed >= 0 && elapsed < 0.9;
      root.current.position.set(target[0], target[1], target[2]);
      root.current.rotation.y = activationYaw.current;
    }
    if (beam.current) {
      beam.current.visible = active;
      const extension = active
        ? MathUtils.clamp((elapsed - 0.12) / 0.25, 0, 1)
        : 0.01;
      beam.current.scale.x = extension;
      beam.current.position.x = (-distance / 2) * extension;
    }
    if (emitter.current)
      emitter.current.rotation.x = Math.sin(elapsed * 12) * 0.025;
  });
  return (
    <group ref={root}>
      <group ref={emitter} position={[distance, 0, 0]}>
        <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.28, 0.38, 1.4, 14]} />
          <meshStandardMaterial
            color="#3d474d"
            metalness={0.72}
            roughness={0.35}
          />
        </mesh>
        <mesh ref={beam} visible={false} position={[-distance / 2, 0, 0]}>
          <boxGeometry args={[distance, 0.055, 0.055]} />
          <meshBasicMaterial color="#66ddff" transparent opacity={0.9} />
        </mesh>
        <pointLight color="#55cdea" intensity={1.8} distance={5} />
      </group>
    </group>
  );
}

function ImpactDust({
  pulse,
  target,
  tool,
  scene,
  playbackRate,
}: {
  pulse: number;
  target: Vec3;
  tool: ToolId;
  scene: ScenePreset;
  playbackRate: number;
}) {
  const root = useRef<Group>(null);
  const clouds = useRef<Array<Mesh | null>>([]);
  const beacon = useRef<Mesh>(null);
  const started = useRef(-10);
  const latestTarget = useRef<Vec3>([...target] as Vec3);
  const latestTool = useRef<ToolId>(tool);
  latestTarget.current = target;
  latestTool.current = tool;
  const lockedTarget = useRef<Vec3>([...target] as Vec3);
  const lockedTool = useRef<ToolId>(tool);
  const activeTool = lockedTool.current;
  const strength =
    activeTool === "dynamite" ? 1.75 : activeTool === "wrecking-ball" ? 1.25 : 0.86;
  const dustColor =
    scene.id === "industrial" || scene.id === "civic"
      ? "#8b7768"
      : scene.id === "homestead" || scene.id === "village"
        ? "#988b78"
        : "#9aa1a1";

  const lastPulse = useRef(0);
  useEffect(() => {
    if (pulse === 0) {
      lastPulse.current = 0;
      started.current = -10;
    } else if (pulse !== lastPulse.current) {
      lastPulse.current = pulse;
      lockedTarget.current = [...latestTarget.current] as Vec3;
      lockedTool.current = latestTool.current;
      started.current = performance.now() / 1000;
    }
  }, [pulse]);

  useFrame(() => {
    const point = lockedTarget.current;
    const elapsed = (performance.now() / 1000 - started.current) * playbackRate;
    if (beacon.current) {
      const aimAlive = pulse > 0 && elapsed >= 0 && elapsed < 0.72;
      beacon.current.visible = aimAlive;
      if (aimAlive) {
        const k = MathUtils.clamp(elapsed / 0.72, 0, 1);
        beacon.current.position.set(point[0], point[1], point[2]);
        beacon.current.scale.setScalar(0.24 + k * 0.45);
        const mat = beacon.current.material as MeshStandardMaterial;
        mat.opacity = (1 - k) * 0.82;
      }
    }
    if (!root.current) return;
    const local = elapsed - impactDelays[lockedTool.current] / 1000;
    const active = pulse > 0 && local >= 0 && local < 1.15;
    root.current.visible = active && !usesSharedDemolitionFeedback(scene.id);
    if (usesSharedDemolitionFeedback(scene.id)) return;
    if (!active) return;
    const progress = MathUtils.clamp(local / 1.15, 0, 1);
    root.current.position.set(point[0], point[1], point[2]);
    clouds.current.forEach((cloud, index) => {
      if (!cloud) return;
      const drift = (index - 2) * 0.28;
      cloud.position.set(
        drift * progress,
        (0.3 + index * 0.16) * progress,
        ((index % 2) - 0.5) * 0.72 * progress,
      );
      cloud.scale.setScalar((0.3 + progress * (1.2 + index * 0.08)) * strength);
      const material = cloud.material as MeshStandardMaterial;
      material.opacity = (1 - progress) * 0.34;
    });
  });

  return (
    <>
      <mesh ref={beacon} visible={false} position={target} raycast={() => {}} renderOrder={90}>
        <sphereGeometry args={[0.42, 14, 10]} />
        <meshStandardMaterial
          color="#ff9d42"
          emissive="#ff7b24"
          emissiveIntensity={1.6}
          transparent
          opacity={0}
          depthTest={false}
          depthWrite={false}
        />
      </mesh>
      <group ref={root} visible={false} position={target}>
        {Array.from({ length: usesSharedDemolitionFeedback(scene.id) ? 0 : 5 }, (_, index) => (
          <mesh
            key={index}
            raycast={() => {}}
            ref={(mesh) => {
              clouds.current[index] = mesh;
            }}
          >
            <icosahedronGeometry args={[0.62, 1]} />
            <meshStandardMaterial
              color={dustColor}
              depthWrite={false}
              opacity={0}
              roughness={1}
              transparent
            />
          </mesh>
        ))}
      </group>
    </>
  );
}

function disposeImportedMesh(root: Group) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<MeshStandardMaterial>();
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    geometries.add(child.geometry);
    const childMaterials = Array.isArray(child.material)
      ? child.material
      : [child.material];
    childMaterials.forEach((material) => {
      if (material instanceof MeshStandardMaterial) materials.add(material);
      else material.dispose();
    });
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

function CustomMeshModel({
  asset,
  onStatus,
}: {
  asset: ImportedMesh;
  onStatus: (slot: MeshSlot, status: string) => void;
}) {
  const [model, setModel] = useState<Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadedRoot: Group | null = null;
    const loadedParts: Group[] = [];
    setModel(null);
    onStatus(
      asset.slot,
      asset.files.length > 1
        ? `Loading ${asset.files.length} parts`
        : "Loading mesh",
    );
    const loader = new GLTFLoader();
    Promise.all(
      asset.files.map(
        (file) =>
          new Promise<Group>((resolve, reject) => {
            loader.load(
              file.url,
              (gltf) => {
                const partRoot = gltf.scene.clone(true);
                partRoot.name = file.name;
                partRoot.userData.sourceFile = file.name;
                loadedParts.push(partRoot);
                resolve(partRoot);
              },
              undefined,
              reject,
            );
          }),
      ),
    )
      .then((partRoots) => {
        const assembly = new Group();
        assembly.name = `${asset.slot}-assembly`;
        partRoots.forEach((partRoot) => assembly.add(partRoot));
        loadedRoot = assembly;
        assembly.traverse((child) => {
          if (!(child instanceof Mesh)) return;
          child.castShadow = true;
          child.receiveShadow = true;
        });

        const bounds = new Box3().setFromObject(assembly);
        const size = bounds.getSize(new Vector3());
        const largest = Math.max(size.x, size.y, size.z, 0.001);
        const targetSize = asset.slot === "building" ? 17 : 78;
        assembly.scale.setScalar(targetSize / largest);
        assembly.updateMatrixWorld(true);

        const normalizedBounds = new Box3().setFromObject(assembly);
        const center = normalizedBounds.getCenter(new Vector3());
        assembly.position.set(
          (asset.slot === "building" ? BUILDING_X : 0) - center.x,
          -normalizedBounds.min.y,
          -center.z,
        );
        assembly.updateMatrixWorld(true);

        if (cancelled) {
          disposeImportedMesh(assembly);
          loadedRoot = null;
          return;
        }
        setModel(assembly);
        onStatus(
          asset.slot,
          asset.files.length > 1
            ? `${asset.files.length} parts assembled`
            : "Mesh ready",
        );
      })
      .catch(() => {
        if (!loadedRoot) {
          loadedParts.forEach((partRoot) => disposeImportedMesh(partRoot));
        }
        if (!cancelled) onStatus(asset.slot, "Could not read mesh assembly");
      });

    return () => {
      cancelled = true;
      if (loadedRoot) disposeImportedMesh(loadedRoot);
    };
  }, [asset, onStatus]);

  return model ? <primitive object={model} /> : null;
}

function ToolActor({
  tool,
  pulse,
  target,
  playbackRate,
  scene,
}: {
  tool: ToolId;
  pulse: number;
  target: Vec3;
  playbackRate: number;
  scene: ScenePreset;
}) {
  const props = { pulse, target, playbackRate };
  switch (tool) {
    case "hammer":
      return <HammerActor {...props} />;
    case "wrecking-ball":
      return <WreckingBallActor {...props} scene={scene} />;
    case "dynamite":
      return <DynamiteActor {...props} />;
    case "crusher":
      return <CrusherActor {...props} scene={scene} />;
    case "plasma":
      return <PlasmaActor {...props} />;
  }
}


function PainterlyIndustrial({ active }: { active: boolean }) {
  const { scene } = useThree();
  const frame = useRef(0);
  const originals = useRef(
    new Map<Mesh, Material | Material[]>()
  );
  const converted = useRef(
    new Map<Material, MeshToonMaterial>()
  );

  const ramp = useMemo(() => {
    const levels = [102, 144, 185, 220, 255];
    const pixels = new Uint8Array(
      levels.flatMap(v => [v, v, v, 255])
    );
    const texture = new DataTexture(
      pixels, levels.length, 1, RGBAFormat
    );
    texture.magFilter = NearestFilter;
    texture.minFilter = NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  }, []);

  const convert = useCallback((source: Material): Material => {
    if (
      !(source instanceof MeshStandardMaterial) ||
      source.transparent ||
      source.opacity < 0.99 ||
      source.userData.noToon
    ) return source;

    const existing = converted.current.get(source);
    if (existing) return existing;

    const toon = new MeshToonMaterial({
      color: source.color.clone(),
      map: source.map,
      normalMap: source.normalMap,
      normalScale: source.normalScale.clone(),
      gradientMap: ramp,
      emissive: source.emissive.clone(),
      emissiveMap: source.emissiveMap,
      emissiveIntensity: source.emissiveIntensity,
      alphaTest: source.alphaTest,
      vertexColors: source.vertexColors,
      side: source.side,
      depthWrite: source.depthWrite,
      polygonOffset: source.polygonOffset,
      polygonOffsetFactor: source.polygonOffsetFactor,
      polygonOffsetUnits: source.polygonOffsetUnits,
    });

    toon.name = source.name + "-painterly";
    converted.current.set(source, toon);
    return toon;
  }, [ramp]);

  const restore = useCallback(() => {
    originals.current.forEach((material, mesh) => {
      mesh.material = material;
    });
    originals.current.clear();
  }, []);

  const apply = useCallback(() => {
    const live = new Set<Mesh>();
    scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      live.add(object);
      if (object.userData.noToon) return;
      if (originals.current.has(object)) return;

      const before = object.material;
      const after = Array.isArray(before)
        ? before.map(convert)
        : convert(before);

      const changed = Array.isArray(before)
        ? Array.isArray(after) && after.some((mat, i) => mat !== before[i])
        : after !== before;

      if (!changed) return;
      originals.current.set(object, before);
      object.material = after;
    });
    // Physics reset and crumble remove meshes without unmounting this effect.
    // Drop those strong references; never dispose materials still in use.
    for (const [mesh, before] of originals.current) {
      if (live.has(mesh)) continue;
      mesh.material = before;
      originals.current.delete(mesh);
    }
    const usedSources = new Set<Material>();
    for (const before of originals.current.values()) {
      if (Array.isArray(before)) for (const material of before) usedSources.add(material);
      else usedSources.add(before);
    }
    const liveMaterials = new Set<Material>();
    for (const mesh of live) {
      const materials = mesh.material;
      if (Array.isArray(materials)) for (const material of materials) liveMaterials.add(material);
      else liveMaterials.add(materials);
    }
    for (const [source, toon] of converted.current) {
      if (!usedSources.has(source) && !liveMaterials.has(toon)) {
        toon.dispose();
        converted.current.delete(source);
      }
    }
  }, [scene, convert]);

  useEffect(() => {
    if (active) {
      apply();
    } else {
      restore();
    }
    return () => {
      restore();
    };
  }, [active, apply, restore]);

  // Pick up newly spawned debris/cluster meshes lazily without hammering the scene graph.
  useFrame(() => {
    if (!active) return;
    frame.current += 1;
    if (frame.current <= 12 || frame.current % 45 === 0) apply();
  });

  useEffect(() => () => {
    restore();
    converted.current.forEach(material => material.dispose());
    converted.current.clear();
    ramp.dispose();
  }, [ramp, restore]);

  return null;
}

function SceneThemeGrade({ darkMode }: { darkMode: boolean }) {
  const { scene } = useThree();
  const frame = useRef(0);

  const gradeMaterials = useCallback(() => {
    scene.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material) => {
        const themed = material as MeshStandardMaterial & { color?: Color };
        if (!(themed.color instanceof Color)) return;
        const data = themed.userData as {
          portfolioTheme?: "light" | "dark";
          portfolioSourceColor?: number;
          portfolioAppliedColor?: number;
        };
        const currentColor = themed.color.getHex();
        if (data.portfolioTheme === (darkMode ? "dark" : "light") &&
            data.portfolioAppliedColor === currentColor) return;
        const colorWasChangedOutsideTheme =
          data.portfolioAppliedColor !== undefined &&
          currentColor !== data.portfolioAppliedColor;

        if (
          data.portfolioSourceColor === undefined ||
          (!darkMode && colorWasChangedOutsideTheme)
        ) {
          data.portfolioSourceColor = currentColor;
        }

        const sourceColor = data.portfolioSourceColor;
        const targetColor = new Color(sourceColor);
        if (darkMode) {
          const hsl = { h: 0, s: 0, l: 0 };
          targetColor.getHSL(hsl);
          targetColor.setHSL(
            hsl.h,
            Math.min(1, hsl.s * 0.82),
            MathUtils.clamp(hsl.l * 0.5 + 0.055, 0.07, 0.48),
          );
        }

        const targetHex = targetColor.getHex();
        if (currentColor !== targetHex) {
          // A color uniform update does not change the shader variant.
          themed.color.copy(targetColor);
        }
        data.portfolioAppliedColor = targetHex;
        data.portfolioTheme = darkMode ? "dark" : "light";
      });
    });
  }, [darkMode, scene]);

  useEffect(gradeMaterials, [gradeMaterials]);
  useFrame(() => {
    frame.current = (frame.current + 1) % 90;
    if (frame.current === 0) gradeMaterials();
  });
  return null;
}

const DestructionScene = memo(function DestructionScene({
  scene, soundMuted = false,
  tool,
  pulse,
  damage,
  resetToken,
  target,
  onTarget,
  onDamage,
  onFailures,
  onProgress,
  debrisHazards,
  wind,
  weather,
  blast,
  onStress,
  customBuilding,
  customEnvironment,
  onMeshStatus,
  darkMode,
  timeScale,
  paused,
  onFps,
  onFirstFrame,
  onControlsReady,
  cameraPreset,
  onCameraPresetChange,
  cameraShakeIntensity,
  cameraAutoOrbit,
  captureFrame,
  painterlyEnabled = true,
  graphics = DEFAULT_GRAPHICS,
  environmentSession,
  roadPreviewMode = "current",
  showDiagnostics = false,
  inspectionView = "live",
  splitRatio = 0.5,
  inspectionTransitionToken = 0,
  onCurrentRoadStats,
  onProposedStats,
  onTelemetry,
}: {
  scene: ScenePreset; soundMuted?: boolean;
  environmentSession?: EnvironmentSession | null;
  tool: ToolId;
  pulse: number;
  damage: number;
  resetToken: number;
  target: TargetSelection;
  onTarget: (target: TargetSelection) => void;
  onDamage: (damage: number) => void;
  onFailures: (records: { id: string; tool: ToolId }[]) => void;
  onProgress: (progress: DemolitionProgress) => void;
  debrisHazards: DebrisHazardRegistry;
  wind?: { x: number; z: number };
  weather?: Weather;
  blast: Blast | null;
  onStress: (status: string) => void;
  customBuilding: ImportedMesh | null;
  customEnvironment: ImportedMesh | null;
  onMeshStatus: (slot: MeshSlot, status: string) => void;
  darkMode: boolean;
  timeScale: number;
  paused: boolean;
  onFps: (fps: number) => void;
  onFirstFrame?: () => void;
  onControlsReady?: () => void;
  cameraPreset?: CameraPresetId;
  onCameraPresetChange?: (preset: CameraPresetId) => void;
  cameraShakeIntensity?: number;
  cameraAutoOrbit?: boolean;
  captureFrame?: number;
  painterlyEnabled?: boolean;
  graphics?: IndustrialGraphicsSettings;
  roadPreviewMode?: PreviewMode;
  showDiagnostics?: boolean;
  inspectionView?: InspectionViewId;
  splitRatio?: number;
  inspectionTransitionToken?: number;
  onCurrentRoadStats?: (stats: { totalTriangles: number; drawCalls: number }) => void;
  onProposedStats?: (stats: ProposedRoadDiagnostics["stats"]) => void;
  onTelemetry?: (telemetry: LiveRenderTelemetry) => void;
}) {
  const structuralSceneParts = useMemo(
    () => withHeroInteriors(scene, environmentSession?.resolved.buildingParts ?? createBuilding(scene)),
    [scene, environmentSession],
  );
  const environment = useMemo(() => environmentSession?.resolved.layout ?? createEnvironment(scene), [environmentSession, scene]);
  const machineParts = structuralSceneParts;
  const machineryObstacles = useMemo(() => {
    if(scene.id!=="industrial" || environmentSession?.resolved.definition.content.mode==="configured")
      return machineObstacles(machineParts,environment.props);
    // The city replaces legacy district props; park against its actual plots.
    return [...machineObstacles(machineParts,[]),...M3_PARCELS.map(p=>({
      minX:Math.min(...p.plot.map(v=>v[0])),maxX:Math.max(...p.plot.map(v=>v[0])),
      minZ:Math.min(...p.plot.map(v=>v[1])),maxZ:Math.max(...p.plot.map(v=>v[1])),source:"world" as const,
    }))];
  }, [machineParts, environment.props,scene.id,environmentSession]);
  const machineryBuildingHeight = useMemo(() => machineParts.length ?
    Math.max(...machineParts.map(p=>p.position[1]+p.scale[1]/2)) - Math.min(...machineParts.map(p=>p.position[1]-p.scale[1]/2)) : 8, [machineParts]);

  const configured = environmentSession?.resolved.definition.content.mode === "configured";
  const cameraConfig = useMemo(
    () => cameraSceneFromExistingWorld(scene, structuralSceneParts, environment.props),
    [scene, environment, structuralSceneParts],
  );
  const keyTarget = useMemo(() => new Object3D(), []);
  const leftClipPlane = useMemo(() => new Plane(new Vector3(-1, 0, 0), 0), []);
  const rightClipPlane = useMemo(() => new Plane(new Vector3(1, 0, 0), 0), []);
  const currentRoadClipPlanes = useMemo(
    () => (scene.id === "industrial" && roadPreviewMode === "side-by-side" ? [leftClipPlane] : undefined),
    [scene.id, roadPreviewMode, leftClipPlane],
  );
  const proposedRoadClipPlanes = useMemo(
    () => (scene.id === "industrial" && roadPreviewMode === "side-by-side" ? [rightClipPlane] : undefined),
    [scene.id, roadPreviewMode, rightClipPlane],
  );

  useEffect(() => {
    debrisHazards.current.clear();
  }, [customBuilding, resetToken, scene.id]);

  const metroScene = scene.id === "metro";
  const liveClearance = scene.id === "industrial" ||
    isRuralV14Frame(scene.id, structuralSceneParts) ||
    (scene.id === "village" && structuralSceneParts.length > 0 && structuralSceneParts.every(p => p.id.startsWith("village-machiya-"))) ||
    (scene.id === "civic" && CIVIC_CAPABILITIES.cameraClearance) ||
    (metroScene && METRO_CAPABILITIES.cameraClearance);
  const sceneBackground =
    metroScene ? (darkMode ? METRO_ART.nightSky : METRO_ART.sky) :
    scene.id === "village"
      ? (darkMode ? "#303d3c" : "#d8e3d8")
      : scene.id === "homestead"
        ? (darkMode ? RURAL.lighting.darkSky : RURAL.lighting.sky)
        : scene.id === "industrial" && painterlyEnabled
        ? "#617889"
        : (darkMode ? "#030405" : scene.sky);
  const sceneGround =
    scene.id === "village"
      ? (darkMode ? "#2f3d36" : "#b3be98")
      : scene.id === "homestead"
        ? (darkMode ? "#2b3629" : "#adb88c")
        : scene.id === "civic"
          ? (darkMode ? "#24282b" : "#c8c3b6")
          : scene.id === "metro"
            ? (darkMode ? "#1d2328" : "#a8b2b6")
            : scene.id === "industrial" && painterlyEnabled
              ? "#636b66"
              : (darkMode ? "#090b0c" : scene.ground);
  const legacyGroundGeom = useMemo(
    () => createWorldScaledBoxGeometry(WORLD_EXTENT, 0.7, WORLD_EXTENT, 34),
    [],
  );
  useEffect(() => () => legacyGroundGeom.dispose(), [legacyGroundGeom]);
  const legacyGroundMat = useMemo(() => {
    if (scene.id === "industrial") {
      return getCachedSurfaceMaterial("ground", sceneGround, 0.97, 0, "groundTurf");
    }
    const groundMapKind =
      scene.id === "homestead"
        ? "meadowGround"
        : scene.id === "village"
          ? "villageEarthGround"
          : scene.id === "civic"
            ? "civicStoneGround"
            : "metroUrbanGround";
    const map = architecturalTexture(groundMapKind);
    return new MeshStandardMaterial({
      color: sceneGround,
      ...(map ? { map } : {}),
      roughness: scene.id === "metro" ? 0.92 : 0.96,
      metalness: 0,
    });
  }, [scene.id, sceneGround]);
  useEffect(() => {
    if (scene.id === "industrial") return;
    return () => {
      legacyGroundMat.dispose();
    };
  }, [scene.id, legacyGroundMat]);
  // Weather (rule 12) dims the scene's own lights and takes over the fog and
  // sky colour; WeatherLayer adds the rain and the night key light.
  const [efficiencyTier, setEfficiencyTier] = useState<EfficiencyTier>(0);
  const handleEfficiencyTierChange = useCallback((tier: EfficiencyTier) => {
    setEfficiencyTier(tier);
  }, []);
  useEffect(() => {
    setEfficiencyTier(0);
  }, [resetToken, scene.id]);
  const sky = weatherSettings(weather ?? null, prefersReducedMotion());
  const light = sky.ambientIntensity;
  const activeHorizonColor = sky.fog ? sky.fog.color : sceneBackground;
  return (
    <>
      {!configured && <>
        <color attach="background" args={[activeHorizonColor]} />
        <AtmosphericSkyDome horizonColor={activeHorizonColor} darkMode={darkMode} />
        {sky.fog ? null : <fog attach="fog" args={[sceneBackground,
          scene.id === "industrial"
            ? 46 + (1 - graphics.haze) * 44
            : scene.id === "village"
              ? 42 + (1 - graphics.haze) * 28
              : scene.id === "homestead"
                ? 46 + (1 - graphics.haze) * 26
                : metroScene
                  ? 62 + (1 - graphics.haze) * 36
                  : 54 + (1 - graphics.haze) * 32,
          scene.id === "industrial"
            ? 112 + (1 - graphics.haze) * 66
            : scene.id === "village"
              ? 124 + (1 - graphics.haze) * 52
              : scene.id === "homestead"
                ? 132 + (1 - graphics.haze) * 54
                : metroScene
                  ? 166 + (1 - graphics.haze) * 64
                  : 146 + (1 - graphics.haze) * 58
        ]} />}
      </>}
      <WeatherLayer
        weather={weather ?? null}
        reducedMotion={prefersReducedMotion()}
      />
      <SceneThemeGrade darkMode={darkMode && scene.id !== "village" && !(scene.id === "industrial" && painterlyEnabled && !configured)} />
      <PainterlyIndustrial
        active={scene.id === "industrial" && painterlyEnabled && !configured}
      />
      <IndustrialEffects settings={graphics} efficiencyTier={efficiencyTier} active={usesSharedDemolitionFeedback(scene.id) && captureFrame === undefined} />
      {/* V3 industrial grade: one shadow-casting golden-hour SUN, cool sky
          bounce, and a cheap non-shadowing shopfront practical. This replaces
          the previous 2048px shadow spotlight + large scene-wide fill. */}
      {configured && environmentSession && <EnvironmentLighting
        definition={environmentSession.resolved.definition}
        graphics={graphics} weather={weather ?? null}
        reducedMotion={prefersReducedMotion()}
      />}
      {!configured && (scene.id === "industrial" ? (
        <>
          <ambientLight intensity={(painterlyEnabled ? .35 * graphics.indirect : darkMode ? .07 : .17) * light} />
          <hemisphereLight args={[
            painterlyEnabled ? "#d3e3e9" : darkMode ? "#52616c" : "#c2d3df",
            painterlyEnabled ? "#958c77" : darkMode ? "#141919" : "#817468",
            (painterlyEnabled ? .8 * graphics.indirect : darkMode ? .45 : .66) * light
          ]} />
          <directionalLight
            castShadow
            position={[BUILDING_X - 22, 18, 28]}
            color={painterlyEnabled ? "#ffcb96" : "#ffd3a2"}
            intensity={(painterlyEnabled ? graphics.sun : darkMode ? 1.5 : 2.25) * light}
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
            shadow-camera-left={-27}
            shadow-camera-right={27}
            shadow-camera-top={27}
            shadow-camera-bottom={-27}
            shadow-camera-near={2}
            shadow-camera-far={90}
            shadow-bias={-0.00025}
            shadow-normalBias={0.035}
            shadow-radius={2.5}
          />
          {Array.from({length:graphics.practicalLights},(_,index)=>{
            const positions:Vec3[]=[
              [BUILDING_X-3.0,2.7,6.2],
              [BUILDING_X+12,3.0,-7],
              [BUILDING_X-18,3.5,13],
              [BUILDING_X+22,3.5,19],
            ];
            return <pointLight
              key={index} position={positions[index]}
              color={index===1?"#ffe0ae":"#ffb879"}
              intensity={(index===0?2.2:.95)*light}
              distance={index===0?12:8}
              decay={2}
            />;
          })}
        </>
      ) : scene.id === "civic" ? (
        <CivicLighting darkMode={darkMode} weatherIntensity={light} sun={graphics.sun} indirect={graphics.indirect} practicalLights={graphics.practicalLights} />
      ) : metroScene ? (
        <MetroLighting darkMode={darkMode} weatherIntensity={light} sun={graphics.sun} indirect={graphics.indirect} practicalLights={graphics.practicalLights} />
      ) : scene.id === "village" ? (
        <MachiyaLighting darkMode={darkMode} weatherIntensity={light}
          sun={graphics.sun} indirect={graphics.indirect} practicalLights={graphics.practicalLights} />
      ) : scene.id === "homestead" ? (
        <RuralLighting darkMode={darkMode} weatherIntensity={light}
          sun={graphics.sun} indirect={graphics.indirect} practicalLights={graphics.practicalLights} />
      ) : (
        <>
          <ambientLight intensity={(darkMode ? 0.18 : 0.5) * light} />
          <hemisphereLight
            args={darkMode
              ? ["#2a3a48", "#050505", 0.65 * light]
              : [scene.sky, scene.ground, 0.85 * light]}
          />
          <primitive object={keyTarget} position={[BUILDING_X, 0, 0]} />
          <spotLight
            castShadow
            target={keyTarget}
            position={[BUILDING_X - 20, 24, 34]}
            color="#ffe0bd"
            intensity={(darkMode ? 7 : 5.5) * light}
            angle={0.7}
            penumbra={0.85}
            decay={0}
            distance={0}
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-bias={-0.0004}
            shadow-normalBias={0.03}
            shadow-radius={3}
            shadow-camera-near={10}
            shadow-camera-far={150}
          />
          <directionalLight
            position={[BUILDING_X + 24, 10, -16]}
            color="#7f9cc4"
            intensity={(darkMode ? 0.45 : 0.6) * light}
          />
        </>
      ))}
      {captureFrame === undefined ? (
        <>
          {scene.id === "industrial" && !configured && inspectionView !== "live" ? (
            <RoadInspectionCamera
              viewId={inspectionView}
              transitionToken={inspectionTransitionToken}
            />
          ) : (
            <CinematicCameraController
              key={scene.id}
              {...cameraConfig}
              liveClearanceEnabled={liveClearance}
              selectedTarget={{ point: target.point }}
              preset={cameraPreset}
              onPresetChange={onCameraPresetChange}
              shakeIntensity={cameraShakeIntensity}
              autoOrbit={cameraAutoOrbit}
              onReady={onControlsReady}
            />
          )}
          <SceneTelemetry onFps={onFps} />
        </>
      ) : (
        <CaptureCamera frame={captureFrame} />
      )}
      {scene.id === "industrial" && (
        <IndustrialImpactFX
          pulse={pulse} tool={tool} point={target.point}
          enabled={captureFrame === undefined}
        />
      )}
      {false && scene.id === "industrial" && !configured && (
        <>
          {onTelemetry && <PreviewTelemetryCollector onTelemetry={onTelemetry!} />}
          <SplitCompareClipController
            active={roadPreviewMode === "side-by-side"}
            splitRatio={splitRatio}
            leftPlane={leftClipPlane}
            rightPlane={rightClipPlane}
          />
          <RoadGeometryPreviewLayer
            mode={roadPreviewMode}
            showDiagnostics={showDiagnostics}
            clippingPlanes={proposedRoadClipPlanes}
            onProposedStats={onProposedStats}
          />
        </>
      )}
      {/* ponytail: wind is uniform drift (tilted gravity on loose debris),
          not aerodynamics; add per-body drag forces if gusts are needed. */}
      <EnvironmentAppearanceProvider
        definition={environmentSession?.resolved.definition}
        resources={environmentSession?.resources}
      >
      <Physics
        key={`${environmentSession?.revision ?? scene.id}:${resetToken}`}
        gravity={[wind?.x ?? 0, -12, wind?.z ?? 0]}
        paused={paused}
        timeStep={timeScale / 60}
      >
        {configured && environmentSession ? (
          <EnvironmentGround definition={environmentSession.resolved.definition}
            rain={weather === "rain"} />
        ) : <RigidBody type="fixed" colliders={false}>
          <mesh
            receiveShadow
            position={[0, -0.35, 0]}
            geometry={legacyGroundGeom}
            material={legacyGroundMat}
          />
          <CuboidCollider
            args={[WORLD_EXTENT / 2, 0.35, WORLD_EXTENT / 2]}
            position={[0, -0.35, 0]}
            // Wet ground in rain: debris slides further. Otherwise default.
            friction={weather === "rain" ? 0.2 : undefined}
          />
        </RigidBody>}
        {customEnvironment ? (
          <CustomMeshModel asset={customEnvironment} onStatus={onMeshStatus} />
        ) : captureFrame !== undefined ? (
          <group>
            {scene.id !== "industrial" && (
              <WorldHorizonKit
                sceneId={scene.id}
                darkMode={darkMode}
                foregroundProps={environment.props}
              />
            )}
            {scene.id === "village" && <ConnectedPowerLines props={environment.props} />}
            {scene.id === "civic" && <CivicLandscapeKit layout={environment} quality="medium" />}
            {metroScene && <MetroDistrict layout={environment} />}
            {scene.id === "village" && <MachiyaStreetKit quality="medium" props={environment.props} />}
            {scene.id === "homestead" && (
              <RuralLandscapeKit layout={environment} parts={structuralSceneParts}
                seed={scene.seed} quality="medium" />
            )}
            {environment.surfaces
              .filter(surface => scene.id !== "homestead" || surface.kind !== "path")
              .map((surface) => (
                <Surface
                  key={surface.id}
                  surface={surface}
                  surfaces={environment.surfaces}
                  showCrosswalk={scene.id !== "industrial" && scene.id !== "village"}
                  showMarkings={scene.id !== "village"}
                />
              ))}
            {environment.props
              .filter(prop => (scene.id !== "civic" || !civicUsesCustomProp(prop)) &&
                !(metroScene && prop.kind === "building") &&
                !(scene.id === "village" && prop.kind === "mountain") &&
                (scene.id !== "homestead" || !["field", "fence", "mountain"].includes(prop.kind)))
              .map((prop) => (
              <group
                key={prop.id}
                position={prop.position}
                rotation={prop.rotation ?? [0, 0, 0]}
              >
                <PropModel prop={prop} time={0} />
              </group>
            ))}
          </group>
        ) : (
          <Environment
            scene={scene}
            darkMode={darkMode}
            layoutOverride={environmentSession?.resolved.layout}
            partsOverride={environmentSession?.resolved.buildingParts}
            showIndustrialMarkings={!configured}
            hideIndustrialRoads={scene.id === "industrial" && !configured && roadPreviewMode === "proposed"}
            industrialRoadClippingPlanes={scene.id === "industrial" && !configured ? currentRoadClipPlanes : undefined}
            onCurrentRoadStats={onCurrentRoadStats}
            dangerActive={pulse > 0 || damage > 0}
            impactPoint={target.point}
            debrisHazards={debrisHazards}
            playbackRate={paused ? 0 : timeScale}
            impactToken={pulse}
            resetToken={resetToken}
            agentsQuality={
              graphics.debrisDetail === "low"
                ? "low"
                : graphics.resolution >= 1.15
                  ? "ultra"
                  : graphics.debrisDetail === "high"
                    ? "high"
                    : "medium"
            }
          />
        )}
        {configured && environmentSession && <EnvironmentModels definition={environmentSession.resolved.definition} resources={environmentSession.resources} />}
        {customBuilding ? (
          <CustomMeshModel asset={customBuilding} onStatus={onMeshStatus} />
        ) : (
          <BuildingAssembly soundMuted={soundMuted}
            scene={scene}
            partsOverride={structuralSceneParts}
            environmentDefinition={environmentSession?.resolved.definition}
            tool={tool}
            pulse={pulse}
            resetToken={resetToken}
            target={target}
            onTarget={onTarget}
            onDamage={onDamage}
            onFailures={onFailures}
            onProgress={onProgress}
            onStress={onStress}
            debrisHazards={debrisHazards}
            playbackRate={paused ? 0 : timeScale}
            blast={blast}
            detail={graphics.debrisDetail}
            onEfficiencyTierChange={handleEfficiencyTierChange}
          />
        )}
        {captureFrame === undefined && !customBuilding && (
          <M31MachineryActor
            tool={tool}
            pulse={pulse}
            target={target.point}
            playbackRate={paused ? 0 : timeScale}
            scene={scene}
            resetToken={resetToken}
            groundHeight={configured ? environmentSession?.resolved.definition.content.terrain.groundHeight : 0}
            obstacles={machineryObstacles}
            buildingHeight={machineryBuildingHeight}
          />
        )}
        {!customBuilding && blast && (
          <M31MachineryActor
            tool="dynamite"
            pulse={blast.id}
            target={blast.point}
            playbackRate={paused ? 0 : timeScale}
            scene={scene}
            resetToken={resetToken}
            groundHeight={configured ? environmentSession?.resolved.definition.content.terrain.groundHeight : 0}
            obstacles={machineryObstacles}
            buildingHeight={machineryBuildingHeight}
          />
        )}
        <SceneFirstFrame onFrame={onFirstFrame} />
        {liveClearance && captureFrame === undefined && inspectionView === "live" && <LiveCameraClearance district={scene.id === "industrial" && !configured} />}
      </Physics>
      </EnvironmentAppearanceProvider>
      {captureFrame === undefined && !customBuilding && (
        <>
          <ImpactDust
            pulse={pulse}
            target={target.point}
            tool={tool}
            scene={scene}
            playbackRate={timeScale}
          />
          {blast ? (
            <ImpactDust
              pulse={blast.id}
              target={blast.point}
              tool="dynamite"
              scene={scene}
              playbackRate={timeScale}
            />
          ) : null}
          {/* The HUD records the last impact; no persistent 3D marker
              pointing at a part that may already have detached. */}
        </>
      )}
    </>
  );
});

function playToolSound(tool: ToolId) {
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return;
  const context = new AudioContextClass();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const frequencies: Record<ToolId, number> = {
    hammer: 115,
    "wrecking-ball": 72,
    dynamite: 48,
    crusher: 84,
    plasma: 520,
  };
  oscillator.type = tool === "plasma" ? "sawtooth" : "triangle";
  oscillator.frequency.setValueAtTime(frequencies[tool], context.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(
    Math.max(34, frequencies[tool] * 0.45),
    context.currentTime + 0.28,
  );
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.34);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.36);
  oscillator.addEventListener("ended", () => void context.close());
}

type SimulationState =
  | "loading"
  | "ready"
  | "running"
  | "paused"
  | "resetting"
  | "reduced-performance"
  | "error";

const playbackRates = [0.5, 1, 2] as const;

export function DestructionLab({
  darkMode = false,
  onUnavailable,
  onFirstFrame,
  onControlsReady,
}: {
  darkMode?: boolean;
  /** Called when the scene cannot render, so the page can show its fallback. */
  onUnavailable?: () => void;
  onFirstFrame?: () => void;
  onControlsReady?: () => void;
}) {
  const [sceneIndex, setSceneIndex] = useState(2);
  const environmentRuntime = useEnvironmentRuntime("industrial-block");
  const environmentSession = sceneIndex === 2 ? environmentRuntime.state.session : null;
  const [painterlyEnabled, setPainterlyEnabled] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>("hero");
  const [cameraShakeIntensity, setCameraShakeIntensity] = useState(0.65);
  const [cameraAutoOrbit, setCameraAutoOrbit] = useState(false);
  const [roadPreviewMode, setRoadPreviewMode] = useState<PreviewMode>("current");
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [inspectionView, setInspectionView] = useState<InspectionViewId>("live");
  const [splitRatio, setSplitRatio] = useState<number>(0.5);
  const [inspectionTransitionToken, setInspectionTransitionToken] = useState(0);
  const [telemetry, setTelemetry] = useState<LiveRenderTelemetry>({
    fps: 0,
    frameTimeMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
  });
  const [roadStats, setRoadStats] = useState<RoadComparisonStats>({
    currentTriangles: 0,
    currentDrawCalls: 0,
    proposedTriangles: 0,
    proposedDrawCalls: 0,
    filletCount: 0,
    crosswalkCount: 0,
    manholeCount: 0,
    gullyCount: 0,
    repairPatchCount: 0,
  });
  const handleCurrentRoadStats = useCallback(
    (stats: { totalTriangles: number; drawCalls: number }) => {
      setRoadStats((prev) =>
        prev.currentTriangles === stats.totalTriangles && prev.currentDrawCalls === stats.drawCalls
          ? prev
          : { ...prev, currentTriangles: stats.totalTriangles, currentDrawCalls: stats.drawCalls },
      );
    },
    [],
  );
  const handleProposedRoadStats = useCallback(
    (stats: ProposedRoadDiagnostics["stats"]) => {
      setRoadStats((prev) =>
        prev.proposedTriangles === stats.totalTriangles && prev.proposedDrawCalls === stats.drawCalls
          ? prev
          : {
              ...prev,
              proposedTriangles: stats.totalTriangles,
              proposedDrawCalls: stats.drawCalls,
              filletCount: stats.filletCount,
              crosswalkCount: stats.crosswalkCount,
              manholeCount: stats.manholeCount,
              gullyCount: stats.gullyCount,
              repairPatchCount: stats.repairPatchCount,
            },
      );
    },
    [],
  );
  const handleInspectionViewChange = useCallback((view: InspectionViewId) => {
    setInspectionView(view);
    setInspectionTransitionToken((token) => token + 1);
  }, []);
  const [isProceduralModalOpen, setIsProceduralModalOpen] = useState<boolean>(false);
  const [activeMenu, setActiveMenu] = useState<
    "stats" | "contract" | "scene" | "graphics" | null
  >(null);
  const toggleMenu = useCallback(
    (menu: "stats" | "contract" | "scene" | "graphics") => {
      setActiveMenu((current) => (current === menu ? null : menu));
    },
    [],
  );
  const [graphics, setGraphics] = useState<IndustrialGraphicsSettings>({...DEFAULT_GRAPHICS});
  const [tool, setTool] = useState<ToolId>("wrecking-ball");
  const [pulse, setPulse] = useState(0);
  const [resetToken, setResetToken] = useState(0);
  const [damage, setDamage] = useState(0);
  const [muted, setMuted] = useState(false);
  const [stressStatus, setStressStatus] = useState("Load paths stable");
  const [, setStructuralProgress] = useState<DemolitionProgress>(
    () => assessDemolitionProgress(createBuilding(scenePresets[2]), new Set<string>()),
  );
  const [timeScale, setTimeScale] = useState<number>(1);
  const [paused, setPaused] = useState(false);
  const [fps, setFps] = useState(0);
  const fpsRef = useRef(0);
  const activeMenuRef = useRef(activeMenu);
  activeMenuRef.current = activeMenu;
  const handleFps = useCallback((nextFps: number) => {
    fpsRef.current = nextFps;
    if (activeMenuRef.current === "stats" || activeMenuRef.current === "graphics") {
      setFps(nextFps);
    }
  }, []);
  useEffect(() => {
    if (activeMenu === "stats" || activeMenu === "graphics") {
      setFps(fpsRef.current);
    }
  }, [activeMenu]);
  const [debrisCount, setDebrisCount] = useState(0);
  const [energy, setEnergy] = useState(0);
  const [contractId, setContractId] = useState(contracts[0].id);
  const [uses, setUses] = useState<ToolUse[]>([]);
  const [failedOrder, setFailedOrder] = useState<FailedRecord[]>([]);
  const [debris, setDebris] = useState<DebrisSnapshot[]>([]);
  const [attemptId, setAttemptId] = useState(0);
  // Rule 20: the gas leak's one free blast per attempt.
  const [blast, setBlast] = useState<Blast | null>(null);
  const blastAttempt = useRef(-1);
  // Simulated seconds since the first tool use (follows time scale, pause).
  const [elapsed, setElapsed] = useState(0);
  const clock = useRef({ base: 0, since: 0, rate: 0 });
  const simNow = useCallback(() => {
    const { base, since, rate } = clock.current;
    return base + (rate ? ((performance.now() - since) / 1000) * rate : 0);
  }, []);
  const debrisHazards = useRef(new Map<string, DebrisHazard>());
  // Failures arrive as the building reports them; stamp new ones with the
  // simulated time they fell.
  const receiveFailures = useCallback(
    (records: { id: string; tool: ToolId }[]) => {
      setFailedOrder((previous) => {
        if (records.length === 0) return previous.length ? [] : previous;
        const known = new Set(previous.map((record) => record.id));
        const at = simNow();
        const added = records
          .filter((record) => !known.has(record.id))
          .map((record) => ({ ...record, at }));
        return added.length ? [...previous, ...added] : previous;
      });
    },
    [simNow],
  );
  const [damageFlash, setDamageFlash] = useState(false);
  const [simulationState, setSimulationState] =
    useState<SimulationState>("loading");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateTimer = useRef<number | null>(null);
  const previousDamage = useRef(0);
  const softwareGl = useMemo(() => isSoftwareWebGL(), []);
  const reducedPerformance = useMemo(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      (navigator.hardwareConcurrency ?? 8) <= 4
    );
  }, []);
  const customBuilding = useMemo(() => configuredMesh("building"), []);
  const customEnvironment = useMemo(() => configuredMesh("environment"), []);
  const scene = environmentSession?.resolved.scene ?? scenePresets[sceneIndex];
  const [target, setTarget] = useState<TargetSelection>(() =>
    nearestPartTarget(scene),
  );
  useEffect(() => {
    if (!environmentSession || sceneIndex !== 2) return;
    const resolved = environmentSession.resolved;
    setTool(resolved.definition.destruction.defaultTool);
    setTarget(findDefaultTarget(resolved.buildingParts, resolved.definition.destruction.defaultTarget));
    setStructuralProgress(assessDemolitionProgress(withHeroInteriors(resolved.scene, resolved.buildingParts), new Set<string>()));
    debrisHazards.current.clear();
    setResetToken(value => value + 1);
  }, [environmentSession, sceneIndex]);
  const contract =
    contracts.find((item) => item.id === contractId) ?? contracts[0];
  const contractParts = useMemo(
    () => withHeroInteriors(scene, environmentSession?.resolved.buildingParts ?? createBuilding(scene)),
    [environmentSession, scene],
  );
  const site = useMemo(() => siteFeatures(scene), [scene]);
  // Rule 19. Starts from storage (0 if it is unavailable) and stays usable
  // in memory if saving fails.
  const [reputation, setReputation] = useState<ReputationState>(() => ({
    score: loadReputation(),
    applied: [],
  }));
  const lockReason = (item: (typeof contracts)[number]) =>
    isLocked(reputation.score, item.minReputation) ??
    contractAvailability(item, site, contractParts);
  const contractRun = { uses, failedOrder, elapsed, debris, attemptId };
  const assessment = assessContract(contract, contractParts, contractRun, site);
  const blockReason = toolBlockReason(
    contract,
    contractParts,
    contractRun,
    tool,
    site,
  );
  const ActiveToolIcon = toolIcons[tool];

  const clearStateTimer = useCallback(() => {
    if (stateTimer.current === null) return;
    window.clearTimeout(stateTimer.current);
    stateTimer.current = null;
  }, []);

  const queueReady = useCallback(
    (delay = 460) => {
      clearStateTimer();
      stateTimer.current = window.setTimeout(() => {
        stateTimer.current = null;
        setSimulationState(
          reducedPerformance ? "reduced-performance" : "ready",
        );
      }, delay);
    },
    [clearStateTimer, reducedPerformance],
  );

  const updateMeshStatus = useCallback(() => undefined, []);

  const selectScene = (index: number, keepEnvironment = false) => {
    const nextScene = scenePresets[index];
    if (index === 2 && !keepEnvironment && environmentRuntime.state.id !== "industrial-block") {
      void environmentRuntime.select("industrial-block");
    }
    setSimulationState("resetting");
    setPaused(false);
    setSceneIndex(index);
    setCameraPreset("hero");
    setInspectionView("live");
    setRoadPreviewMode("current");
    setShowDiagnostics(false);
    setTool(nextScene.defaultTool);
    setTarget(nearestPartTarget(nextScene));
    setDamage(0);
    setDebrisCount(0);
    setEnergy(0);
    setUses([]);
    setElapsed(0);
    setDebris([]);
    setBlast(null);
    setAttemptId((value) => value + 1);
    clock.current = { base: 0, since: 0, rate: 0 };
    setStressStatus("Load paths stable");
    setPulse(0);
    setResetToken((value) => value + 1);
    queueReady(620);
  };

  const selectEnvironment = (id: string) => {
    if (id === environmentRuntime.state.id && environmentRuntime.state.status === "ready" && sceneIndex === 2) return;
    selectScene(2, true);
    void environmentRuntime.select(id);
  };

  const resetScene = () => {
    setSimulationState("resetting");
    setPaused(false);
    setDamage(0);
    setDebrisCount(0);
    setEnergy(0);
    setUses([]);
    setElapsed(0);
    setDebris([]);
    setBlast(null);
    setAttemptId((value) => value + 1);
    clock.current = { base: 0, since: 0, rate: 0 };
    setStressStatus("Load paths stable");
    setTarget(environmentSession
      ? findDefaultTarget(environmentSession.resolved.buildingParts, environmentSession.resolved.definition.destruction.defaultTarget)
      : nearestPartTarget(scene));
    setPulse(0);
    setResetToken((value) => value + 1);
    queueReady(560);
  };

  const chooseContract = (id: string) => {
    const next = contracts.find((item) => item.id === id);
    if (!next || lockReason(next)) return;
    setContractId(id);
    resetScene();
  };

  const resolveActiveTarget = useCallback(
    (requested?: TargetSelection): TargetSelection => {
      if (requested) return requested;
      const failedSet = new Set(failedOrder.map((record) => record.id));
      if (!failedSet.has(target.partId)) return target;
      const surviving = contractParts.filter((part) => !failedSet.has(part.id));
      if (surviving.length === 0) return target;
      const nextPart = surviving.reduce((best, part) =>
        distanceToPart(target.point, part) < distanceToPart(target.point, best)
          ? part
          : best,
      );
      const resolved: TargetSelection = {
        point: [...nextPart.position] as Vec3,
        partId: nextPart.id,
        label: `${nextPart.kind} - level ${nextPart.level + 1}`,
      };
      setTarget(resolved);
      return resolved;
    },
    [contractParts, failedOrder, target],
  );

  const useTool = useCallback(
    (strikeAt?: TargetSelection) => {
      if (customBuilding || paused) return;
      if (blockReason) {
        setStressStatus(blockReason);
        return;
      }
      const effectiveTarget = resolveActiveTarget(strikeAt);
      const [x, , z] = effectiveTarget.point;
      setUses((value) => [
        ...value,
        { tool, at: simNow(), point: { x, z }, radius: impactRadii[tool] },
      ]);
      setPulse((value) => value + 1);
      setEnergy(toolEnergy[tool]);
      setSimulationState("running");
      clearStateTimer();
      stateTimer.current = window.setTimeout(
        () => {
          stateTimer.current = null;
          setSimulationState(
            reducedPerformance ? "reduced-performance" : "ready",
          );
        },
        (impactDelays[tool] + 1050) / timeScale,
      );
      if (!muted) playToolSound(tool);
    },
    [
      blockReason,
      clearStateTimer,
      customBuilding,
      muted,
      paused,
      reducedPerformance,
      resolveActiveTarget,
      simNow,
      timeScale,
      tool,
    ],
  );

  // Apply each finished attempt to reputation exactly once.
  const finished =
    contract.id !== "free" && assessment.result !== "running"
      ? assessment.result
      : null;
  const violations = assessment.meters.filter((meter) => !meter.ok).length;
  useEffect(() => {
    if (!finished) return;
    setReputation((previous) =>
      applyAttempt(previous, { attemptId, result: finished, violations }),
    );
  }, [attemptId, finished, violations]);
  useEffect(() => saveReputation(reputation.score), [reputation.score]);

  // The hazard failed while dormant: one free dynamite-strength blast at it,
  // not counted as a use, charge, cost, noise or energy.
  const hazardBlastDue =
    Boolean(contract.gasLeak) && dormantHazardBlast(contractRun, site);
  useEffect(() => {
    if (!hazardBlastDue || !site.hazard || blastAttempt.current === attemptId) {
      return;
    }
    blastAttempt.current = attemptId;
    setBlast({ id: pulse + 0.5, point: [site.hazard.x, 1.2, site.hazard.z] });
    if (!muted) playToolSound("dynamite");
  }, [attemptId, hazardBlastDue, muted, pulse, site.hazard]);

  const contractActive =
    contract.id !== "free" &&
    uses.length > 0 &&
    assessment.result === "running" &&
    !paused;
  // The clock runs only while a contract is live; fold its reading whenever
  // that or the time scale changes, so `simNow` stays exact between ticks.
  useEffect(() => {
    clock.current = {
      base: simNow(),
      since: performance.now(),
      rate: contractActive ? timeScale : 0,
    };
    if (!contractActive) return;
    const timer = window.setInterval(() => setElapsed(simNow()), 250);
    return () => window.clearInterval(timer);
  }, [contractActive, simNow, timeScale]);

  const strikeTarget = useCallback(
    (nextTarget: TargetSelection) => {
      if (customBuilding || paused) return;
      setActiveMenu(null);
      setTarget(nextTarget);
      useTool(nextTarget);
    },
    [customBuilding, paused, useTool],
  );

  const commandCamera = (command: CameraCommand) =>
    sendCameraCommand(canvasRef.current, command);

  const togglePause = () => {
    setPaused((value) => {
      const next = !value;
      setSimulationState(
        next ? "paused" : reducedPerformance ? "reduced-performance" : "ready",
      );
      return next;
    });
  };

  useEffect(() => {
    const triggerTool = () => useTool();
    window.addEventListener(DESTRUCTION_USE_TOOL_EVENT, triggerTool);
    return () =>
      window.removeEventListener(DESTRUCTION_USE_TOOL_EVENT, triggerTool);
  }, [useTool]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveMenu(null);
        return;
      }
      if (
        event.code === "Space" &&
        document.activeElement === canvasRef.current
      ) {
        event.preventDefault();
        useTool();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [useTool]);

  // Ground debris for the HUD count and the contract rules. Only publish a
  // new snapshot when it changed, so idle ticks don't re-render the lab.
  useEffect(() => {
    let signature = "";
    const timer = window.setInterval(() => {
      const snapshot = [...debrisHazards.current.values()].map((hazard) => ({
        x: hazard.x,
        z: hazard.z,
        r: hazard.radius,
      }));
      const next = snapshot
        .map((piece) => `${piece.x.toFixed(1)},${piece.z.toFixed(1)}`)
        .join(";");
      setDebrisCount(snapshot.length);
      if (next === signature) return;
      signature = next;
      setDebris(snapshot);
    }, 300);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (damage > previousDamage.current) {
      setDamageFlash(true);
      const timer = window.setTimeout(() => setDamageFlash(false), 360);
      previousDamage.current = damage;
      return () => window.clearTimeout(timer);
    }
    previousDamage.current = damage;
  }, [damage]);

  useEffect(() => clearStateTimer, [clearStateTimer]);

  const labRootRef = useRef<HTMLDivElement>(null);
  const topbarRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useLabContainerMetrics(labRootRef, topbarRef, dockRef);

  useEffect(() => {
    const syncFs = () => {
      const host = labRootRef.current?.closest<HTMLElement>(".demolition-lab-host");
      setIsFullscreen(Boolean(host && document.fullscreenElement === host));
    };
    document.addEventListener("fullscreenchange", syncFs);
    return () => document.removeEventListener("fullscreenchange", syncFs);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const host = labRootRef.current?.closest<HTMLElement>(".demolition-lab-host");
    if (!host) return;
    if (document.fullscreenElement === host) {
      void document.exitFullscreen?.().catch(() => {});
    } else if (typeof host.requestFullscreen === "function") {
      void host.requestFullscreen().catch(() => {});
    }
  }, []);

  const stateLabel = {
    loading: "Loading world",
    ready: "Live destruction demo",
    running: "Simulation running",
    paused: "Simulation paused",
    resetting: "Resetting world",
    "reduced-performance": "Reduced-performance mode",
    error: "Demo unavailable",
  }[simulationState];

  return (
    <div
      ref={labRootRef}
      className="destruction-lab"
      data-state={simulationState}
      data-active-menu={activeMenu ?? "none"}
      id="destruction-demo"
    >
      <div
        className="lab-canvas-wrap"
        style={{ position: "relative" }}
        onPointerDown={(event) => {
          if (activeMenu === null) return;
          const targetEl = event.target as HTMLElement | null;
          if (!targetEl?.closest(".lab-hud-topbar") && !targetEl?.closest(".lab-glass-panel")) {
            setActiveMenu(null);
          }
        }}
      >
        <DestructionErrorBoundary
          onError={() => {
            setSimulationState("error");
            onUnavailable?.();
          }}
        >
          <Canvas
            shadows={softwareGl ? false : "soft"}
            dpr={softwareGl ? 1 : [1, 1.2]}
            camera={{
              position: [16, 18, 37],
              fov: 42,
              near: 0.18,
              far: 450,
            }}
            gl={{ antialias: !softwareGl, powerPreference: "high-performance" }}
            onCreated={({ gl }) => {
              gl.toneMapping = ACESFilmicToneMapping;
              gl.toneMappingExposure = 1.08;
              canvasRef.current = gl.domElement;
              gl.domElement.dataset.liquidIgnore = "true";
              setSimulationState(
                reducedPerformance ? "reduced-performance" : "ready",
              );
            }}
            aria-label="Interactive destruction world. Use the mouse wheel to zoom and drag to orbit; right-drag or two fingers to pan."
          >
            {(sceneIndex !== 2 || environmentRuntime.state.status === "ready") && <DestructionScene
              graphics={graphics}
              painterlyEnabled={painterlyEnabled}
              environmentSession={environmentSession}
              scene={scene}
              tool={tool}
              pulse={pulse}
              damage={damage}
              resetToken={resetToken}
              target={target}
              onTarget={strikeTarget}
              onDamage={setDamage}
              onFailures={receiveFailures}
              onProgress={setStructuralProgress}
              debrisHazards={debrisHazards}
              wind={contract.wind}
              weather={contract.weather}
              blast={blast}
              onStress={setStressStatus}
              customBuilding={customBuilding}
              customEnvironment={customEnvironment}
              onMeshStatus={updateMeshStatus}
              darkMode={darkMode}
              timeScale={timeScale}
              paused={paused}
              onFps={handleFps}
              onControlsReady={onControlsReady}
              cameraPreset={cameraPreset}
              onCameraPresetChange={setCameraPreset}
              cameraShakeIntensity={cameraShakeIntensity}
              cameraAutoOrbit={cameraAutoOrbit}
              onFirstFrame={onFirstFrame}
              roadPreviewMode={roadPreviewMode}
              showDiagnostics={showDiagnostics}
              inspectionView={inspectionView}
              splitRatio={splitRatio}
              inspectionTransitionToken={inspectionTransitionToken}
              onCurrentRoadStats={handleCurrentRoadStats}
              onProposedStats={handleProposedRoadStats}
              onTelemetry={setTelemetry}
            />}
          </Canvas>
        </DestructionErrorBoundary>

        <PersistentFpsBadge hidden={activeMenu !== null} />
        <LabCameraQuickControls
          key={scene.id}
          canvasRef={canvasRef}
          hidden={activeMenu !== null}
        />

        {false && sceneIndex === 2 && environmentSession?.resolved.definition.content.mode !== "configured" && (
          <>
            <PreviewDiagnosticToolbar
              mode={roadPreviewMode}
              onModeChange={setRoadPreviewMode}
              splitRatio={splitRatio}
              onSplitRatioChange={setSplitRatio}
              inspectionView={inspectionView}
              onInspectionViewChange={handleInspectionViewChange}
              showDiagnostics={showDiagnostics}
              onToggleDiagnostics={setShowDiagnostics}
              onOpenProceduralModal={() => setIsProceduralModalOpen(true)}
              qualityPreset={graphics.debrisDetail}
              telemetry={telemetry}
              roadStats={roadStats}
            />
            <ProceduralPreviewModal
              isOpen={isProceduralModalOpen}
              onClose={() => setIsProceduralModalOpen(false)}
              defaultEnvironmentId="industrial"
            />
          </>
        )}

        {simulationState === "loading" ? (
          <div className="lab-loading" role="status">
            <span>
              <i />
            </span>
            <strong>Building the destruction world</strong>
            <small>Loading geometry, physics, traffic, and tools</small>
          </div>
        ) : null}

        {/* Unified layered-glass HUD layer: Row 1 controls + container-measured panels/drawers */}
        <div className="lab-hud-layer">
          <div ref={topbarRef} className="lab-hud-topbar" aria-label="Simulation controls">
            <div className="lab-hud-group lab-hud-left">
              <div className="lab-popover-anchor">
                <button
                  type="button"
                  className="lab-hud-trigger lab-stats-trigger"
                  aria-label={`Simulation stats: ${Math.round(damage)}% damaged, ${debrisCount} debris`}
                  data-open={activeMenu === "stats"}
                  data-flash={damageFlash}
                  aria-expanded={activeMenu === "stats"}
                  aria-controls="lab-stats-popover"
                  onClick={() => toggleMenu("stats")}
                >
                  <span className="lab-live-dot" aria-hidden="true" />
                  <span className="lab-trigger-metric">{Math.round(damage)}%</span>
                  <span className="lab-trigger-sep" aria-hidden="true">·</span>
                  <span className="lab-trigger-sub">{debrisCount} debris</span>
                  <ChevronDown size={14} className="lab-trigger-caret" aria-hidden="true" />
                </button>

                <LabGlassPanel
                  id="lab-stats-popover"
                  title={stateLabel}
                  ariaLabel="Simulation stats"
                  align="left"
                  open={activeMenu === "stats"}
                  keepMounted
                  onClose={() => setActiveMenu(null)}
                  closeLabel="Close stats"
                >
                  <div className="lab-stats-grid">
                    <span>
                      <small title="Failed parts divided by all building parts">Part failures</small>
                      <AnimatedCounter
                        value={damage}
                        format={(value) => `${Math.round(value)}%`}
                      />
                    </span>
                    <span>
                      <small>Debris pieces</small>
                      <AnimatedCounter value={debrisCount} />
                    </span>
                    <span>
                      <small>Energy</small>
                      <AnimatedCounter
                        value={energy}
                        format={(value) => `${value.toFixed(1)} kJ`}
                      />
                    </span>
                    <span>
                      <small>FPS</small>
                      <AnimatedCounter value={fps} />
                    </span>
                  </div>

                  <div className="lab-target-inline">
                    <Crosshair size={14} aria-hidden="true" />
                    <div>
                      <small>Selected target</small>
                      <strong>
                        {customBuilding?.name ??
                          (failedOrder.some((record) => record.id === target.partId)
                            ? "Destroyed — auto-retargeting next part"
                            : target.label)}
                      </strong>
                      <span className="lab-stress-note">{stressStatus}</span>
                    </div>
                  </div>

                  {/* Telemetry portal target stays mounted inside this panel so it never floats over the 3D scene */}
                  <div className="lab-telemetry-slot" data-w04-telemetry-slot />
                </LabGlassPanel>
              </div>

              {sceneIndex === 2 && environmentRuntime.state.status === "error" && (
                <div role="alert" className="lab-environment-error">
                  Environment load failed: {environmentRuntime.state.error}
                </div>
              )}
            </div>

            <div className="lab-hud-group lab-hud-right">
              <div className="lab-popover-anchor">
                <button
                  type="button"
                  className="lab-hud-trigger"
                  aria-label={contract.id === "free" ? "Demolition contract" : `Contract: ${contract.title}`}
                  data-open={activeMenu === "contract"}
                  aria-expanded={activeMenu === "contract"}
                  aria-controls="lab-contract-popover"
                  onClick={() => toggleMenu("contract")}
                >
                  <ClipboardList size={14} aria-hidden="true" />
                  <span>{contract.id === "free" ? "Contract" : contract.title}</span>
                  <ChevronDown size={14} className="lab-trigger-caret" aria-hidden="true" />
                </button>
                <LabGlassPanel
                  id="lab-contract-popover"
                  title="Demolition Contract"
                  ariaLabel="Demolition Contract"
                  align="right"
                  open={activeMenu === "contract"}
                  onClose={() => setActiveMenu(null)}
                  closeLabel="Close contract menu"
                >
                  <ContractCard
                    contracts={contracts}
                    contract={contract}
                    assessment={assessment}
                    reputation={reputation.score}
                    lockReason={lockReason}
                    onChoose={chooseContract}
                    onRetry={resetScene}
                  />
                </LabGlassPanel>
              </div>

              <div className="lab-popover-anchor">
                <button
                  type="button"
                  className="lab-hud-trigger"
                  aria-label="Scene and camera controls"
                  data-open={activeMenu === "scene"}
                  aria-expanded={activeMenu === "scene"}
                  aria-controls="lab-settings-panel"
                  onClick={() => toggleMenu("scene")}
                >
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  <span>Scene &amp; Camera</span>
                  <ChevronDown size={14} className="lab-trigger-caret" aria-hidden="true" />
                </button>
                <LabGlassPanel
                  id="lab-settings-panel"
                  title="Scene · Camera · Time"
                  ariaLabel="Gameplay controls"
                  align="right"
                  open={activeMenu === "scene"}
                  onClose={() => setActiveMenu(null)}
                  closeLabel="Close scene controls"
                  className="lab-control-stack"
                >

                  <LayeredGlassAsset
                    asset="environment_selector"
                    className="lab-environment-glass"
                    contentClassName="lab-environment-selector"
                  >
                    <label className="lab-control-label" htmlFor="lab-primary-environment">
                      Environment
                    </label>
                    <select
                      id="lab-primary-environment"
                      className="lab-primary-environment"
                      aria-label="Environment"
                      data-testid="m3h-environment-select"
                      value={sceneIndex === 2 ? environmentRuntime.state.id : `classic:${sceneIndex}`}
                      disabled={environmentRuntime.state.status === "loading"}
                      onChange={(event) => {
                        const id = event.currentTarget.value;
                        if (id.startsWith("classic:")) selectScene(Number(id.slice(8)));
                        else selectEnvironment(id);
                      }}
                    >
                      <optgroup label="Current environments">
                        {environmentRuntime.registry.list(false).map((def) => (
                          <option value={def.id} key={def.id}>
                            {def.label}
                          </option>
                        ))}
                        {environmentRuntime.registry
                          .list(true)
                          .filter(
                            (def) =>
                              def.status === "synthetic-test" &&
                              def.id === environmentRuntime.state.id,
                          )
                          .map((def) => (
                            <option value={def.id} key={def.id}>
                              {def.label} (test only)
                            </option>
                          ))}
                      </optgroup>
                      <optgroup label="Classic scenes">
                        {scenePresets.map(
                          (preset, index) =>
                            index !== 2 && (
                              <option value={`classic:${index}`} key={preset.id}>
                                {preset.label}
                              </option>
                            ),
                        )}
                      </optgroup>
                    </select>
                    <p className="lab-environment-current" aria-live="polite">
                      {scene.label}
                    </p>
                    <details className="lab-advanced-settings">
                      <summary>Advanced · test environments</summary>
                      {environmentRuntime.registry
                        .list(true)
                        .filter((def) => def.status === "synthetic-test")
                        .map((def) => (
                          <button
                            key={def.id}
                            type="button"
                            className="lab-test-environment"
                            disabled={environmentRuntime.state.status === "loading"}
                            onClick={() => selectEnvironment(def.id)}
                          >
                            Load {def.label} (test only)
                          </button>
                        ))}
                      <p>Test scenes are for diagnostics, not production gameplay.</p>
                    </details>
                  </LayeredGlassAsset>

                  <LayeredGlassAsset
                    asset="camera_controls"
                    className="lab-camera-glass"
                    contentClassName="lab-camera-controls"
                  >
                    <span className="lab-control-label">Camera</span>
                    <div>
                      <button
                        type="button"
                        title="Focus building"
                        aria-label="Focus building"
                        onClick={() => commandCamera("focus")}
                      >
                        <Rotate3D aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Zoom out"
                        aria-label="Zoom out"
                        onClick={() => commandCamera("zoom-out")}
                      >
                        <ZoomOut aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Zoom in"
                        aria-label="Zoom in"
                        onClick={() => commandCamera("zoom-in")}
                      >
                        <ZoomIn aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Reset camera"
                        aria-label="Reset camera"
                        onClick={() => commandCamera("reset")}
                      >
                        <Maximize2 aria-hidden="true" />
                      </button>
                    </div>
                    <div className="m3-camera-tools">
                      <select
                        className="lab-camera-preset-select"
                        aria-label="Camera preset"
                        value={cameraPreset}
                        onChange={(event) =>
                          commandCamera({
                            type: "preset",
                            preset: event.target.value as CameraPresetId,
                          })
                        }
                      >
                        {Object.values(CAMERA_PRESETS).map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label="Focus selected target"
                        title="Focus selected target (F)"
                        onClick={() => commandCamera("focus-target")}
                      >
                        <Crosshair aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Toggle cinematic auto-orbit"
                        title="Toggle cinematic auto-orbit"
                        aria-pressed={cameraAutoOrbit}
                        onClick={() => setCameraAutoOrbit((value) => !value)}
                      >
                        <RotateCcw aria-hidden="true" />
                      </button>
                      <label className="lab-camera-shake-label">
                        Shake
                        <input
                          className="lab-camera-shake-slider"
                          aria-label="Camera shake intensity"
                          type="range"
                          min="0"
                          max="2"
                          step="0.1"
                          value={cameraShakeIntensity}
                          onChange={(event) =>
                            setCameraShakeIntensity(Number(event.target.value))
                          }
                        />
                      </label>
                    </div>
                  </LayeredGlassAsset>

                  <LayeredGlassAsset
                    asset="time_scale_control"
                    className="lab-time-glass"
                    contentClassName="lab-time-controls"
                  >
                    <span className="lab-control-label">Time scale</span>
                    <div>
                      <button
                        type="button"
                        data-active={paused}
                        aria-label={paused ? "Resume simulation" : "Pause simulation"}
                        onClick={togglePause}
                      >
                        {paused ? (
                          <Play aria-hidden="true" />
                        ) : (
                          <Pause aria-hidden="true" />
                        )}
                      </button>
                      {playbackRates.map((rate) => (
                        <button
                          type="button"
                          data-active={!paused && timeScale === rate}
                          key={rate}
                          onClick={() => {
                            setPaused(false);
                            setTimeScale(rate);
                            setSimulationState(
                              reducedPerformance ? "reduced-performance" : "ready",
                            );
                          }}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </LayeredGlassAsset>

                  {scene.id === "industrial" && (
                    <button
                      type="button"
                      className="lab-painterly-toggle"
                      aria-label="Toggle painterly rendering"
                      aria-pressed={painterlyEnabled}
                      onClick={() => setPainterlyEnabled((value) => !value)}
                    >
                      {painterlyEnabled ? "Painterly: ON" : "Painterly: OFF"}
                    </button>
                  )}

                  <LayeredGlassAsset
                    asset="keyboard_help_bar"
                    className="lab-keyboard-glass"
                    contentClassName="lab-keyboard-help"
                  >
                    <span>
                      <kbd>Click</kbd> Strike part
                    </span>
                    <span>
                      <kbd>Drag</kbd> Orbit
                    </span>
                    <span>
                      <kbd>Wheel</kbd> Zoom
                    </span>
                    <span>
                      <kbd>Space</kbd> Attack
                    </span>
                  </LayeredGlassAsset>
                </LabGlassPanel>
              </div>

              <div className="lab-popover-anchor lab-graphics-dock">
                <IndustrialGraphicsStudio
                  settings={graphics}
                  onChange={setGraphics}
                  onReset={() => setGraphics({ ...DEFAULT_GRAPHICS })}
                  fps={fps}
                  open={activeMenu === "graphics"}
                  onOpenChange={(next) => setActiveMenu(next ? "graphics" : null)}
                />
              </div>

              <button
                type="button"
                className="lab-hud-trigger lab-hud-icon-only"
                aria-label={muted ? "Turn sound on" : "Mute sound"}
                title={muted ? "Turn sound on" : "Mute sound"}
                onClick={() => setMuted((value) => !value)}
              >
                {muted ? (
                  <VolumeX size={15} aria-hidden="true" />
                ) : (
                  <Volume2 size={15} aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                className="lab-hud-trigger lab-hud-icon-only"
                aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                onClick={toggleFullscreen}
              >
                {isFullscreen ? (
                  <Minimize2 size={14} aria-hidden="true" />
                ) : (
                  <Maximize2 size={14} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Clean, unobstructed bottom weapon & attack dock (Golden UI Reference) */}
        <div ref={dockRef} className="lab-bottom-dock">
          <div className="lab-dock-status" aria-live="polite">
            <Crosshair size={12} aria-hidden="true" />
            <span>
              {blockReason
                ? blockReason
                : failedOrder.some((record) => record.id === target.partId)
                  ? "Part destroyed · Click any section or press Use to continue"
                  : `Target: ${target.label} · Click building to strike`}
            </span>
          </div>

          <LayeredGlassAsset
            asset="tool_chip_bar"
            className="lab-tool-chip-glass"
            contentClassName="lab-tool-list"
            aria-label="Destruction tool selector"
          >
            {(Object.keys(toolLabels) as ToolId[]).map((toolId) => {
              const Icon = toolIcons[toolId];
              const toolBlocked = Boolean(
                toolBlockReason(contract, contractParts, contractRun, toolId, site),
              );
              return (
                <button
                  key={toolId}
                  className="lab-icon-button"
                  data-active={tool === toolId}
                  data-blocked={toolBlocked}
                  aria-pressed={tool === toolId}
                  aria-label={toolLabels[toolId]}
                  title={
                    toolBlocked
                      ? `${toolLabels[toolId]} (restricted by current contract)`
                      : toolLabels[toolId]
                  }
                  type="button"
                  onClick={() => {
                    setTool(toolId);
                    setActiveMenu(null);
                  }}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{toolLabels[toolId]}</span>
                </button>
              );
            })}
            <div className="lab-action-buttons" role="group" aria-label="Tool actions">
              <button
                className="lab-use-tool"
                type="button"
                aria-label={`Use ${toolLabels[tool]}`}
                title={blockReason ?? `Attack target with ${toolLabels[tool]}`}
                disabled={Boolean(customBuilding) || paused || Boolean(blockReason)}
                onClick={() => useTool()}
              >
                <ActiveToolIcon size={16} aria-hidden="true" />
                Use <span className="lab-use-tool-name">{toolLabels[tool]}</span>
              </button>
              <button
                className="lab-reset-tool"
                type="button"
                aria-label="Reset scene"
                title="Reset scene"
                onClick={resetScene}
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          </LayeredGlassAsset>
        </div>

        {simulationState === "running" ? (
          <span className="lab-impact-indicator" aria-hidden="true">
            <Activity /> Impact in progress
          </span>
        ) : null}
      </div>
    </div>
  );
}

// DEV-only entry, lazily imported by App; the production page never mounts it.
export function HomesteadCapture() {
  const [frame, setFrame] = useState(0);
  const debrisHazards = useRef(new Map<string, DebrisHazard>());
  const scene = scenePresets[0];
  const noop = useCallback(() => {}, []);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 99999 }}>
      <input
        aria-label="Capture frame"
        type="number"
        min={0}
        max={300}
        value={frame}
        style={{
          position: "fixed",
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: "none",
        }}
        onChange={(event) =>
          setFrame(Math.max(0, Math.min(300, Number(event.target.value))))
        }
      />
      <Canvas
        orthographic
        shadows="basic"
        dpr={1}
        camera={{
          position: [16.2, 15.7, 40],
          zoom: 30,
          near: CAMERA_NEAR_CLIP,
          far: 500,
        }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        <DestructionScene
          scene={scene}
          tool="hammer"
          pulse={0}
          damage={0}
          resetToken={0}
          target={nearestPartTarget(scene)}
          onTarget={noop}
          onDamage={noop}
          onFailures={noop}
          onProgress={noop}
          debrisHazards={debrisHazards}
          blast={null}
          onStress={noop}
          customBuilding={null}
          customEnvironment={null}
          onMeshStatus={noop}
          darkMode={false}
          timeScale={0}
          paused
          onFps={noop}
          captureFrame={frame}
        />
      </Canvas>
    </div>
  );
}
