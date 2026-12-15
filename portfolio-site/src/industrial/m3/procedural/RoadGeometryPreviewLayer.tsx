import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MathUtils,
  MeshStandardMaterial,
  Plane,
  Vector3,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { envSurfaceTexture } from "@/components/lab/industrialTextures";
import { createSurfaceNoiseTexture } from "../city/districtSurface";
import { M3_ROAD_GRAPH, roadElevation, type XZ } from "../city/roadGraph";
import { HERO_CLEARANCE } from "../city/parcels";
import {
  buildProposedIndustrialRoads,
  type ProposedRoadDiagnostics,
} from "./proposedRoadGeometry";

export type PreviewMode = "current" | "proposed" | "side-by-side";
export type InspectionViewId =
  | "live"
  | "cinematic"
  | "topdown"
  | "intersection"
  | "curve"
  | "sidewalk"
  | "crossing"
  | "ground";

export interface LiveRenderTelemetry {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface RoadComparisonStats {
  currentTriangles: number;
  currentDrawCalls: number;
  proposedTriangles: number;
  proposedDrawCalls: number;
  filletCount: number;
  crosswalkCount: number;
  manholeCount: number;
  gullyCount: number;
  repairPatchCount: number;
}

export interface RoadInspectionPresetSpec {
  id: Exclude<InspectionViewId, "live">;
  label: string;
  shortLabel: string;
  description: string;
  position: [number, number, number];
  target: [number, number, number];
}

/**
 * Curated world-space inspection angles targeting real M3_ROAD_GRAPH junctions,
 * bends, curb/gutter edges, and crossings in the Industrial District.
 */
export const ROAD_INSPECTION_VIEWS: Record<
  Exclude<InspectionViewId, "live">,
  RoadInspectionPresetSpec
> = {
  cinematic: {
    id: "cinematic",
    label: "Cinematic Overview",
    shortLabel: "Overview",
    description: "Default industrial district framing around the hero block and foreground streets",
    position: [15.5, 19.5, 38.5],
    target: [5.5, 1.5, 6.0],
  },
  topdown: {
    id: "topdown",
    label: "Top-Down Diagnostic",
    shortLabel: "Top-Down",
    description: "High plan view showing the entire road network, aprons, fillets, and sidewalk loops",
    position: [3.0, 96.0, 8.5],
    target: [3.0, 0.0, 0.0],
  },
  intersection: {
    id: "intersection",
    label: "Intersection Close-Up",
    shortLabel: "Intersection",
    description: "4-way angled junction (Node r) comparing broken overlapping arcs vs. tangential fillets & domed apron",
    position: [44.5, 12.2, 30.5],
    target: [33.5, 0.2, 18.0],
  },
  curve: {
    id: "curve",
    label: "Road-Curve Close-Up",
    shortLabel: "Road Curve",
    description: "Perimeter sweeping bend (Nodes d–e–f) showing smooth spline curvature, crown, and outer curb sweep",
    position: [63.0, 12.5, -14.5],
    target: [48.5, 0.2, -24.5],
  },
  sidewalk: {
    id: "sidewalk",
    label: "Sidewalk & Curb Edge",
    shortLabel: "Curb & Gutter",
    description: "Low angle along Market Frontage showing recessed pavers, vertical curb, depressed gutter, and storm gully",
    position: [-2.5, 3.4, 24.2],
    target: [6.8, 0.15, 14.4],
  },
  crossing: {
    id: "crossing",
    label: "Crossing Close-Up",
    shortLabel: "Crosswalk",
    description: "Purposeful weathered crosswalk, dropped curb tactile edge, and right-lane stop bar at Node p",
    position: [-14.0, 8.2, 27.5],
    target: [-3.5, 0.2, 18.0],
  },
  ground: {
    id: "ground",
    label: "Ground Pedestrian",
    shortLabel: "Pedestrian",
    description: "Eye-level perspective standing on the south sidewalk looking down Market Frontage toward Node r",
    position: [-5.5, 1.85, 22.8],
    target: [24.0, 1.35, 17.5],
  },
};

function buildLineSegmentsGeometry(polylines: readonly XZ[][], raise: number): BufferGeometry {
  const positions: number[] = [];
  for (const poly of polylines) {
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i];
      const b = poly[i + 1];
      positions.push(
        a[0],
        roadElevation(a[0], a[1]) + raise,
        a[1],
        b[0],
        roadElevation(b[0], b[1]) + raise,
        b[1],
      );
    }
  }
  const geom = new BufferGeometry();
  geom.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geom.computeBoundingSphere();
  return geom;
}

function buildCrossingsDiagGeometry(
  crossings: ProposedRoadDiagnostics["crossingZones"],
): BufferGeometry {
  const positions: number[] = [];
  for (const c of crossings) {
    const tx = c.dir[0], tz = c.dir[1];
    const px = -tz, pz = tx;
    const hl = c.length * 0.5;
    const hw = c.width * 0.5;
    const corners: XZ[] = [
      [c.center[0] - tx * hl - px * hw, c.center[1] - tz * hl - pz * hw],
      [c.center[0] + tx * hl - px * hw, c.center[1] + tz * hl - pz * hw],
      [c.center[0] + tx * hl + px * hw, c.center[1] + tz * hl + pz * hw],
      [c.center[0] - tx * hl + px * hw, c.center[1] - tz * hl + pz * hw],
    ];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      positions.push(
        a[0],
        roadElevation(a[0], a[1]) + 0.19,
        a[1],
        b[0],
        roadElevation(b[0], b[1]) + 0.19,
        b[1],
      );
    }
  }
  const geom = new BufferGeometry();
  geom.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geom.computeBoundingSphere();
  return geom;
}

function buildHeroClearanceGeometry(): BufferGeometry {
  const { minX, maxX, minZ, maxZ } = HERO_CLEARANCE;
  const corners: XZ[] = [
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
  ];
  const positions: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    positions.push(a[0], 0.32, a[1], b[0], 0.32, b[1]);
  }
  const geom = new BufferGeometry();
  geom.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geom.computeBoundingSphere();
  return geom;
}

// Reusable scratch vectors (zero per-frame GC allocation)
const _pNear = new Vector3();
const _pFar = new Vector3();
const _pTopNear = new Vector3();
const _vFwd = new Vector3();
const _vUp = new Vector3();
const _normal = new Vector3();

/**
 * Updates left & right screen-aligned vertical clipping planes every frame
 * when Split Compare mode is active. Works identically for Perspective & Orthographic cameras.
 */
export function SplitCompareClipController({
  active,
  splitRatio,
  leftPlane,
  rightPlane,
}: {
  active: boolean;
  splitRatio: number;
  leftPlane: Plane;
  rightPlane: Plane;
}) {
  const { gl } = useThree();

  useEffect(() => {
    const prev = gl.localClippingEnabled;
    gl.localClippingEnabled = active;
    return () => {
      gl.localClippingEnabled = prev;
    };
  }, [gl, active]);

  useFrame(({ camera }) => {
    if (!active) return;
    camera.updateMatrixWorld();
    const xNdc = splitRatio * 2 - 1;
    _pNear.set(xNdc, 0, -1).unproject(camera);
    _pFar.set(xNdc, 0, 1).unproject(camera);
    _pTopNear.set(xNdc, 1, -1).unproject(camera);

    _vFwd.subVectors(_pFar, _pNear);
    _vUp.subVectors(_pTopNear, _pNear);
    // In Three.js right-handed space, vFwd x vUp points toward screen +X (RIGHT side)
    _normal.crossVectors(_vFwd, _vUp).normalize();

    if (Number.isFinite(_normal.x) && _normal.lengthSq() > 0.5) {
      rightPlane.setFromNormalAndCoplanarPoint(_normal, _pNear);
      leftPlane.setFromNormalAndCoplanarPoint(_normal.clone().negate(), _pNear);
    }
  }, 0);

  return null;
}

/**
 * Reads genuine WebGL renderer telemetry (FPS, frame time, draw calls, triangles,
 * geometries, textures) without modifying scene state.
 */
export function PreviewTelemetryCollector({
  onTelemetry,
}: {
  onTelemetry: (telemetry: LiveRenderTelemetry) => void;
}) {
  const framesRef = useRef(0);
  const lastReportRef = useRef(performance.now());
  const smoothFrameMsRef = useRef(16.6);
  const lastTickRef = useRef(performance.now());

  useFrame(({ gl }) => {
    const now = performance.now();
    const dt = now - lastTickRef.current;
    lastTickRef.current = now;
    if (dt > 0 && dt < 250) {
      smoothFrameMsRef.current = smoothFrameMsRef.current * 0.9 + dt * 0.1;
    }
    framesRef.current += 1;

    const elapsed = now - lastReportRef.current;
    if (elapsed >= 500) {
      const fps = Math.round((framesRef.current * 1000) / Math.max(1, elapsed));
      onTelemetry({
        fps,
        frameTimeMs: Number(smoothFrameMsRef.current.toFixed(1)),
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
      });
      framesRef.current = 0;
      lastReportRef.current = now;
    }
  }, 1);

  return null;
}

/**
 * Isolated inspection camera controller mounted ONLY when the user selects one of the
 * 7 dedicated road inspection views (Intersection, Curve, Curb/Sidewalk, Crosswalk,
 * Pedestrian, Top-Down, Overview). Leaves CinematicCameraController 100% untouched in live mode.
 */
export function RoadInspectionCamera({
  viewId,
  transitionToken,
}: {
  viewId: Exclude<InspectionViewId, "live">;
  transitionToken: number;
}) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  const desiredPos = useRef(new Vector3(...ROAD_INSPECTION_VIEWS[viewId].position));
  const desiredTarget = useRef(new Vector3(...ROAD_INSPECTION_VIEWS[viewId].target));
  const transitioning = useRef(true);

  useEffect(() => {
    const spec = ROAD_INSPECTION_VIEWS[viewId];
    desiredPos.current.set(...spec.position);
    desiredTarget.current.set(...spec.target);
    transitioning.current = true;
  }, [viewId, transitionToken]);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    controls.minDistance = 4.0;
    controls.maxDistance = 135.0;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.screenSpacePanning = true;
    controls.target.copy(desiredTarget.current);
    controls.update();

    const cancelGlide = () => {
      transitioning.current = false;
    };
    controls.addEventListener("start", cancelGlide);
    controlsRef.current = controls;

    return () => {
      controls.removeEventListener("start", cancelGlide);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.1);
    if (transitioning.current) {
      camera.position.x = MathUtils.damp(camera.position.x, desiredPos.current.x, 6.5, dt);
      camera.position.y = MathUtils.damp(camera.position.y, desiredPos.current.y, 6.5, dt);
      camera.position.z = MathUtils.damp(camera.position.z, desiredPos.current.z, 6.5, dt);
      controls.target.x = MathUtils.damp(controls.target.x, desiredTarget.current.x, 6.5, dt);
      controls.target.y = MathUtils.damp(controls.target.y, desiredTarget.current.y, 6.5, dt);
      controls.target.z = MathUtils.damp(controls.target.z, desiredTarget.current.z, 6.5, dt);

      if (
        camera.position.distanceTo(desiredPos.current) < 0.08 &&
        controls.target.distanceTo(desiredTarget.current) < 0.08
      ) {
        camera.position.copy(desiredPos.current);
        controls.target.copy(desiredTarget.current);
        transitioning.current = false;
      }
    }
    controls.update();
  }, -1);

  return null;
}

export interface RoadGeometryPreviewLayerProps {
  mode: PreviewMode;
  showDiagnostics?: boolean;
  clippingPlanes?: Plane[];
  onProposedStats?: (stats: ProposedRoadDiagnostics["stats"]) => void;
}

/**
 * Renders the overhauled Industrial District road system (Catmull-Rom splines,
 * crowned carriageway, tangential fillets, domed junction aprons, depressed gutters,
 * vertical stone curbs, recessed concrete paver sidewalks, restrained crosswalks,
 * and cast-iron drainage) cleanly in isolation for Current / Proposed / Split Compare review.
 */
export function RoadGeometryPreviewLayer({
  mode,
  showDiagnostics = false,
  clippingPlanes,
  onProposedStats,
}: RoadGeometryPreviewLayerProps) {
  const proposed = useMemo(() => buildProposedIndustrialRoads(M3_ROAD_GRAPH), []);

  useEffect(() => {
    onProposedStats?.(proposed.diagnostics.stats);
  }, [proposed, onProposedStats]);

  useEffect(() => {
    return () => {
      proposed.asphalt.dispose();
      proposed.gutters.dispose();
      proposed.curbs.dispose();
      proposed.sidewalks.dispose();
      proposed.verges.dispose();
      proposed.markings.dispose();
      proposed.iron.dispose();
    };
  }, [proposed]);

  const fallbackMicrograin = useMemo(() => createSurfaceNoiseTexture(2719), []);

  useEffect(() => {
    return () => {
      fallbackMicrograin.dispose();
    };
  }, [fallbackMicrograin]);

  const materials = useMemo(() => {
    const clip = clippingPlanes && clippingPlanes.length > 0 ? clippingPlanes : [];
    const hasClip = clip.length > 0;
    const makeMat = (
      texKind: Parameters<typeof envSurfaceTexture>[0] | null,
      roughness: number,
      metalness: number,
      polyOffset?: number,
    ) => {
      const mat = new MeshStandardMaterial({
        color: "#ffffff",
        map: (texKind ? envSurfaceTexture(texKind) : null) ?? fallbackMicrograin,
        vertexColors: true,
        roughness,
        metalness,
        side: DoubleSide,
        clippingPlanes: clip,
        ...(polyOffset !== undefined
          ? {
              polygonOffset: true,
              polygonOffsetFactor: polyOffset,
              polygonOffsetUnits: polyOffset,
            }
          : {}),
      });
      // PainterlyIndustrial converts MeshStandardMaterial to MeshToonMaterial without copying
      // clippingPlanes; allow painterly shading in normal Proposed view, bypass only in Split Compare.
      if (hasClip) {
        mat.userData.noToon = true;
      }
      return mat;
    };

    return {
      asphalt: makeMat("asphalt", 0.93, 0.0),
      gutters: makeMat("sidewalkConcrete", 0.94, 0.0),
      curbs: makeMat("curbStone", 0.85, 0.0),
      sidewalks: makeMat("sidewalkConcrete", 0.89, 0.0),
      verges: makeMat("gravelTrack", 0.99, 0.0),
      markings: makeMat("roadPaint", 0.95, 0.0, -2),
      iron: makeMat(null, 0.58, 0.52, -1.5),
    };
  }, [clippingPlanes, fallbackMicrograin]);

  useEffect(() => {
    return () => {
      materials.asphalt.dispose();
      materials.gutters.dispose();
      materials.curbs.dispose();
      materials.sidewalks.dispose();
      materials.verges.dispose();
      materials.markings.dispose();
      materials.iron.dispose();
    };
  }, [materials]);

  const diagGeoms = useMemo(() => {
    if (!showDiagnostics) return null;
    return {
      splines: buildLineSegmentsGeometry(proposed.diagnostics.splines, 0.22),
      fillets: buildLineSegmentsGeometry(proposed.diagnostics.filletArcs, 0.24),
      sidewalks: buildLineSegmentsGeometry(proposed.diagnostics.sidewalkEdges, 0.21),
      crossings: buildCrossingsDiagGeometry(proposed.diagnostics.crossingZones),
      heroBox: buildHeroClearanceGeometry(),
    };
  }, [showDiagnostics, proposed]);

  useEffect(() => {
    if (!diagGeoms) return;
    return () => {
      diagGeoms.splines.dispose();
      diagGeoms.fillets.dispose();
      diagGeoms.sidewalks.dispose();
      diagGeoms.crossings.dispose();
      diagGeoms.heroBox.dispose();
    };
  }, [diagGeoms]);

  const showProposedMeshes = mode === "proposed" || mode === "side-by-side";

  return (
    <group name="proposed-road-geometry-preview">
      {showProposedMeshes && (
        <group name="proposed-road-surfaces">
          <mesh geometry={proposed.verges} material={materials.verges} receiveShadow frustumCulled={false} />
          <mesh geometry={proposed.asphalt} material={materials.asphalt} receiveShadow frustumCulled={false} />
          <mesh geometry={proposed.gutters} material={materials.gutters} receiveShadow frustumCulled={false} />
          <mesh geometry={proposed.curbs} material={materials.curbs} receiveShadow frustumCulled={false} />
          <mesh geometry={proposed.sidewalks} material={materials.sidewalks} receiveShadow frustumCulled={false} />
          <mesh geometry={proposed.iron} material={materials.iron} receiveShadow frustumCulled={false} />
          <mesh geometry={proposed.markings} material={materials.markings} receiveShadow frustumCulled={false} />
        </group>
      )}

      {showDiagnostics && diagGeoms && (
        <group name="road-geometry-diagnostics">
          <lineSegments geometry={diagGeoms.splines} frustumCulled={false}>
            <lineBasicMaterial color="#38bdf8" />
          </lineSegments>
          <lineSegments geometry={diagGeoms.fillets} frustumCulled={false}>
            <lineBasicMaterial color="#f59e0b" />
          </lineSegments>
          <lineSegments geometry={diagGeoms.sidewalks} frustumCulled={false}>
            <lineBasicMaterial color="#34d399" />
          </lineSegments>
          <lineSegments geometry={diagGeoms.crossings} frustumCulled={false}>
            <lineBasicMaterial color="#e879f9" />
          </lineSegments>
          <lineSegments geometry={diagGeoms.heroBox} frustumCulled={false}>
            <lineBasicMaterial color="#fb923c" />
          </lineSegments>
        </group>
      )}
    </group>
  );
}
