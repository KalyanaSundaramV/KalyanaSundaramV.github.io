import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  OrthographicCamera, PerspectiveCamera, Spherical, Vector3, TOUCH,
  type Object3D,
} from "three";
import { installLabTouchGestures } from "@/lib/labTouchGestures";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CameraDirector } from "./director";
import { MachineOcclusionGuard } from "./rigOcclusion";
import { CAMERA_COMMAND_EVENT, CAMERA_EFFECT_EVENT } from "./events";
import {
  clamp, clampFocus, fitFocusBounds, resolveObstructions, orthoZoomForPerspectiveDistance,
  perspectiveDistanceForOrthoZoom, pointVector, dampFactor,
} from "./math";
import {
  CAMERA_FOV_DEGREES, CAMERA_PRESETS, DEFAULT_CAMERA_ZOOM_LIMITS,
  ORTHOGRAPHIC_VERTICAL_SPAN,
} from "./presets";
import {
  CameraMotionPipeline, type CameraPose, sceneZoomLimits,
  sanitizePose, type CameraMotionConstraints,
} from "./pipeline";
import type {
  CameraBounds, CameraCommand, CameraEffectEvent, CameraFocusRequest,
  CameraObstacle, CameraPoint, CameraPresetId, CameraProjection, CameraZoomLimits,
} from "./types";

type ViewCamera = PerspectiveCamera | OrthographicCamera;
type Runtime = {
  orbit: OrbitControls;
  inputPerspective: PerspectiveCamera;
  inputOrtho: OrthographicCamera;
  camera: ViewCamera;
  projection: CameraProjection;
  queuedProjection: CameraProjection | null;
  queuedPose: CameraPose | null;
  motion: CameraMotionPipeline;
  director: CameraDirector;
  preset: CameraPresetId;
  autoOrbit: boolean;
  intensity: number;
  lastInput: number;
  manualUntil: number;
  dragging: boolean;
  inspection: boolean;
  touchInput: boolean;
  reducedMotion: () => boolean;
  userDistance: number;
  userZoom: number;
  presentedPose: CameraPose | null;
  rigGuard: MachineOcclusionGuard;
  applyPreset: (preset: CameraPresetId) => void;
};
const DEFAULT_PRESET: CameraPresetId = "hero";
const POLAR_MIN = 0.16;
const inspectionLimits = (limits: CameraZoomLimits): CameraZoomLimits => ({
  ...limits, minDistance: 2.5, maxOrthoZoom: Math.max(5, limits.maxOrthoZoom),
});
const polarMaximum = (preset: CameraPresetId) => preset === "street-level" ? 1.63 : 1.44;

function poseForPreset(preset: CameraPresetId, focus: CameraPoint): CameraPose {
  const p = CAMERA_PRESETS[preset];
  const target = pointVector(focus);
  if (preset === "street-level") target.y = Math.min(4, target.y);
  return { target, azimuth: p.azimuth, polar: p.polar,
    distance: p.distance, zoom: p.orthoZoom };
}
const _poseVec = new Vector3();
const _poseSph = new Spherical();
const _shakeRight = new Vector3();
const _shakeUp = new Vector3();

function setPoseOnCamera(camera: ViewCamera, pose: CameraPose): void {
  _poseSph.set(pose.distance, pose.polar, pose.azimuth);
  _poseVec.setFromSpherical(_poseSph).add(pose.target);
  camera.position.copy(_poseVec);
  camera.lookAt(pose.target);
  if (camera instanceof OrthographicCamera) {
    camera.zoom = pose.zoom;
    camera.updateProjectionMatrix();
  }
}
function cameraPose(camera: ViewCamera, target: Vector3, orthoZoom: number): CameraPose {
  _poseVec.subVectors(camera.position, target);
  _poseSph.setFromVector3(_poseVec);
  return { target: target.clone(), distance: _poseSph.radius, polar: _poseSph.phi,
    azimuth: _poseSph.theta, zoom: orthoZoom };
}
function finiteEvent(event: CameraEffectEvent): boolean {
  return !!event && Array.isArray(event.point) && event.point.length === 3 &&
    event.point.every(Number.isFinite) &&
    ["impact", "collapse-start", "major-fragment-fall", "collapse-complete"].includes(event.type);
}

/**
 * CinematicCameraController guarantees that user manual input (orbit, pan, zoom, touch)
 * always takes priority and is never overwritten by lagging, smoothed, or occluded poses.
 * Cinematic framing is subtle, temporary, and applied as an additive focal offset that
 * is immediately cancelled on user input. The user's chosen zoom distance is preserved.
 */
export function CinematicCameraController({
  sceneFocus,
  targetBounds,
  obstacles = [],
  selectedTarget,
  selectedObject,
  preset = DEFAULT_PRESET,
  onPresetChange,
  zoomLimits = DEFAULT_CAMERA_ZOOM_LIMITS,
  shakeIntensity = 0.65,
  autoOrbit = false,
  onReady,
  liveClearanceEnabled = false,
}: {
  sceneFocus: CameraPoint;
  targetBounds: CameraBounds;
  obstacles?: readonly CameraObstacle[];
  selectedTarget?: CameraFocusRequest | null;
  selectedObject?: Object3D | null;
  preset?: CameraPresetId;
  onPresetChange?: (preset: CameraPresetId) => void;
  zoomLimits?: CameraZoomLimits;
  shakeIntensity?: number;
  autoOrbit?: boolean;
  onReady?: () => void;
  liveClearanceEnabled?: boolean;
}) {
  const { gl, set, size, scene: renderScene, camera: mountedCamera } = useThree();
  const originalCamera = useRef<typeof mountedCamera>(mountedCamera);
  const perspective = useMemo(
    () => new PerspectiveCamera(CAMERA_FOV_DEGREES, 1, 0.18, 450), [],
  );
  const ortho = useMemo(() => {
    const camera = new OrthographicCamera(-12, 12, 12, -12, 0.18, 450);
    // Prevent R3F's resize manager from overwriting the meter-based frustum.
    (camera as OrthographicCamera & { manual: boolean }).manual = true;
    return camera;
  }, []);
  const runtime = useRef<Runtime | null>(null);
  const lastSelectedPoint = useRef<[number, number, number] | null>(null);
  const values = useRef({
    sceneFocus, targetBounds, obstacles, selectedTarget, selectedObject,
    zoomLimits, shakeIntensity, autoOrbit, onReady, onPresetChange, liveClearanceEnabled,
    width: size.width, height: size.height,
  });
  values.current = {
    sceneFocus, targetBounds, obstacles, selectedTarget, selectedObject,
    zoomLimits, shakeIntensity, autoOrbit, onReady, onPresetChange, liveClearanceEnabled,
    width: size.width, height: size.height,
  };

  useEffect(() => {
    const aspect = Math.max(0.35, size.width / Math.max(size.height, 1));
    perspective.aspect = aspect;
    perspective.updateProjectionMatrix();
    ortho.left = -ORTHOGRAPHIC_VERTICAL_SPAN * aspect / 2;
    ortho.right = ORTHOGRAPHIC_VERTICAL_SPAN * aspect / 2;
    ortho.top = ORTHOGRAPHIC_VERTICAL_SPAN / 2;
    ortho.bottom = -ORTHOGRAPHIC_VERTICAL_SPAN / 2;
    ortho.updateProjectionMatrix();
    const r = runtime.current;
    if (r) {
      r.inputPerspective.aspect = aspect;
      r.inputPerspective.updateProjectionMatrix();
      r.inputOrtho.left = ortho.left;
      r.inputOrtho.right = ortho.right;
      r.inputOrtho.top = ortho.top;
      r.inputOrtho.bottom = ortho.bottom;
      r.inputOrtho.updateProjectionMatrix();
    }
  }, [perspective, ortho, size.width, size.height]);

  useEffect(() => {
    const inputPerspective = perspective.clone();
    const inputOrtho = ortho.clone();
    const initial = poseForPreset(preset, values.current.sceneFocus);
    const initialAspect = values.current.width / Math.max(1, values.current.height);
    const targetHeight = values.current.targetBounds.max[1] - values.current.targetBounds.min[1];
    if ((initialAspect < 0.85 || targetHeight > 22) && preset === "hero") {
      const limits = sceneZoomLimits(values.current.targetBounds, initialAspect, values.current.zoomLimits);
      const fit = fitFocusBounds(values.current.targetBounds, initialAspect, limits);
      initial.distance = Math.max(initial.distance, fit.distance);
      if (targetHeight > 22) initial.zoom = Math.min(initial.zoom, fit.zoom);
    }
    const config = CAMERA_PRESETS[preset];
    const active = config.projection === "perspective" ? perspective : ortho;
    const inputActive = config.projection === "perspective" ? inputPerspective : inputOrtho;
    const director = new CameraDirector();
    const rigGuard = new MachineOcclusionGuard();
    director.setPreset(preset);
    const motion = new CameraMotionPipeline(initial);
    let inspectionEnabled = false;
    const limitsFor = () => {
      const normal = sceneZoomLimits(values.current.targetBounds,
        values.current.width / Math.max(1, values.current.height), values.current.zoomLimits);
      return inspectionEnabled ? inspectionLimits(normal) : normal;
    };
    const constraints = (id: CameraPresetId): CameraMotionConstraints => ({
      bounds: values.current.targetBounds,
      obstacles: inspectionEnabled
        ? values.current.obstacles.filter(obstacle => obstacle.blocksView !== false)
        : values.current.obstacles,
      limits: limitsFor(), minPolar: POLAR_MIN, maxPolar: inspectionEnabled ? 1.72 : polarMaximum(id),
    });
    const initialFrame = motion.snap(initial, constraints(preset));
    active.position.copy(initialFrame.position);
    active.lookAt(initialFrame.pose.target);
    if (active === ortho) ortho.zoom = initialFrame.pose.zoom;
    active.updateProjectionMatrix();
    setPoseOnCamera(inputActive, initialFrame.pose);
    set({ camera: active }); // R3F raycasting/picking always uses the render camera.

    const oldTouchAction = gl.domElement.style.touchAction;
    const orbit = new OrbitControls(inputActive, gl.domElement);
    const removeTouchGestures = installLabTouchGestures(gl.domElement);
    orbit.touches.ONE = TOUCH.ROTATE;
    orbit.touches.TWO = TOUCH.DOLLY_PAN;
    orbit.target.copy(initialFrame.pose.target);
    orbit.enableDamping = false;
    orbit.enablePan = true;
    orbit.screenSpacePanning = true;
    orbit.enableZoom = true;
    orbit.zoomToCursor = false;
    orbit.zoomSpeed = 0.85;
    orbit.rotateSpeed = 0.58;
    orbit.minPolarAngle = POLAR_MIN;
    orbit.maxPolarAngle = polarMaximum(preset);
    const initLimits = limitsFor();
    orbit.minDistance = initLimits.minDistance;
    orbit.maxDistance = initLimits.maxDistance;
    orbit.minZoom = initLimits.minOrthoZoom;
    orbit.maxZoom = initLimits.maxOrthoZoom;
    orbit.update();

    const motionPreference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const reducedMotion = () => motionPreference?.matches === true;

    const r: Runtime = {
      orbit, camera: active, inputPerspective, inputOrtho, projection: config.projection,
      queuedProjection: null, queuedPose: null, motion, director, preset, autoOrbit, intensity: shakeIntensity,
      lastInput: performance.now(), manualUntil: 0, dragging: false,
      inspection: false, touchInput: false, reducedMotion,
      userDistance: initial.distance, userZoom: initial.zoom,
      presentedPose: null, rigGuard,
      applyPreset: () => {},
    };
    runtime.current = r;

    const writeInput = (pose: CameraPose) => {
      const next = sanitizePose(pose, constraints(r.preset));
      orbit.target.copy(next.target);
      setPoseOnCamera(orbit.object as ViewCamera, next);
      orbit.update();
      motion.setIntent(next);
      r.userDistance = next.distance;
      r.userZoom = next.zoom;
    };
    const manual = () => {
      r.director.interrupt();
      r.lastInput = performance.now();
      r.manualUntil = r.lastInput + 4500;
    };
    const applyPreset = (id: CameraPresetId) => {
      if (!CAMERA_PRESETS[id]) return;
      r.director.setPreset(id);
      rigGuard.reset();
      r.presentedPose = null;
      r.preset = id;
      const target = poseForPreset(id, values.current.sceneFocus);
      const aspect = values.current.width / Math.max(1, values.current.height);
      const tallLandmark = values.current.targetBounds.max[1] - values.current.targetBounds.min[1] > 22;
      if (((aspect < 0.85 && id === "hero") || (tallLandmark && id !== "street-level")) && !r.inspection) {
        const fit = fitFocusBounds(values.current.targetBounds, aspect, limitsFor());
        target.distance = Math.max(target.distance, fit.distance);
        if (tallLandmark) target.zoom = Math.min(target.zoom, fit.zoom);
      }
      r.userDistance = target.distance;
      r.userZoom = target.zoom;
      const projection = CAMERA_PRESETS[id].projection;
      if (projection !== r.projection) {
        r.queuedProjection = projection;
        r.queuedPose = target;
      } else {
        r.queuedProjection = null;
        r.queuedPose = null;
        writeInput(target);
      }
    };
    r.applyPreset = applyPreset;

    const requestFocus = (request: CameraFocusRequest) => {
      if (!request?.point || request.point.length !== 3 ||
          !request.point.every(Number.isFinite)) return;
      manual();
      rigGuard.reset();
      r.presentedPose = null;
      const current = r.queuedPose ?? motion.getIntent();
      const target = clampFocus(pointVector(request.point), values.current.targetBounds);
      // Preserve the user's chosen distance and zoom; do not punch in.
      const goal: CameraPose = {
        ...current, target,
        azimuth: request.preserveAngle === false
          ? CAMERA_PRESETS[r.preset].azimuth : current.azimuth,
        polar: request.preserveAngle === false
          ? CAMERA_PRESETS[r.preset].polar : current.polar,
        distance: r.userDistance || current.distance,
        zoom: r.userZoom || current.zoom,
      };
      if (request.bounds) {
        const fit = fitFocusBounds(request.bounds,
          values.current.width / Math.max(values.current.height, 1), limitsFor());
        goal.distance = fit.distance;
        goal.zoom = fit.zoom;
        r.userDistance = fit.distance;
        r.userZoom = fit.zoom;
      }
      if (r.queuedPose) r.queuedPose = goal;
      else writeInput(goal);
      if (reducedMotion() && !r.queuedPose) motion.snap(goal, constraints(r.preset));
    };

    const command = (detail: CameraCommand) => {
      if (detail === "focus") requestFocus({ point: values.current.sceneFocus });
      else if (detail === "focus-target") {
        const selected = values.current.selectedTarget;
        const object = values.current.selectedObject;
        if (object) {
          object.updateWorldMatrix(true, false);
          const v = object.getWorldPosition(new Vector3());
          requestFocus({ point: [v.x, v.y, v.z] });
        } else if (selected) requestFocus(selected);
      } else if (detail === "reset") {
        manual();
        applyPreset("hero");
        values.current.onPresetChange?.("hero");
      } else if (detail === "zoom-in" || detail === "zoom-out") {
        manual();
        const goal = r.queuedPose ?? motion.getIntent();
        const m = detail === "zoom-in" ? 1 / 1.2 : 1.2;
        goal.distance *= m;
        goal.zoom /= m;
        r.userDistance = goal.distance;
        r.userZoom = goal.zoom;
        if (r.queuedPose) r.queuedPose = goal;
        else writeInput(goal);
      } else if (detail && typeof detail === "object") {
        if (detail.type === "preset" && CAMERA_PRESETS[detail.preset]) {
          manual();
          applyPreset(detail.preset);
          values.current.onPresetChange?.(detail.preset);
        } else if (detail.type === "inspection") {
          manual();
          inspectionEnabled = detail.enabled;
          if (values.current.liveClearanceEnabled && detail.enabled && r.projection === "orthographic") {
            r.queuedProjection = "perspective";
            r.queuedPose = null; // reproject the existing intent, not a stale orthographic pose
          }
          r.inspection = detail.enabled;
          rigGuard.reset();
          r.presentedPose = null;
          // Do not teleport through geometry. Enable close zoom and free orbit;
          // the user chooses the view. On exit reapply the normal constraints.
          const limits = limitsFor();
          orbit.minDistance = limits.minDistance;
          orbit.maxDistance = limits.maxDistance;
          orbit.minZoom = limits.minOrthoZoom;
          orbit.maxZoom = limits.maxOrthoZoom;
          orbit.maxPolarAngle = constraints(r.preset).maxPolar;
          if (!r.inspection) writeInput(motion.getIntent());
        } else if (detail.type === "focus") requestFocus(detail.request);
        else if (detail.type === "auto-orbit") r.autoOrbit = detail.enabled;
        else if (detail.type === "shake-intensity") r.intensity = clamp(detail.intensity, 0, 2);
      }
    };
    const onCommand = (event: Event) =>
      command((event as CustomEvent<CameraCommand>).detail);
    const onEffect = (event: Event) => {
      const detail = (event as CustomEvent<CameraEffectEvent>).detail;
      if (!finiteEvent(detail)) return;
      const now = performance.now();
      director.event(detail, now);
      // Manual interaction always wins over destruction follow
      if (r.dragging || now < r.manualUntil) director.interrupt();
    };
    const onCanvasInput = () => {
      manual();
      if (document.activeElement !== gl.domElement &&
          !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName ?? "")) {
        gl.domElement.focus({ preventScroll: true });
      }
    };
    const onStart = () => {
      r.dragging = true;
      manual();
      gl.domElement.style.cursor = "grabbing";
    };
    const onEnd = () => {
      r.dragging = false;
      r.lastInput = performance.now();
      r.manualUntil = r.lastInput + 4500;
      gl.domElement.style.cursor = "grab";
    };
    const onPointerDown = (event: PointerEvent) => {
      r.touchInput = event.pointerType === "touch";
      onCanvasInput();
      // Never overwrite OrbitControls intent with lagging/smoothed poses on pointerdown.
    };
    const onWheel = () => {
      manual();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey ||
          document.activeElement !== gl.domElement) return;
      const key = event.key.toLowerCase();
      const ids = Object.keys(CAMERA_PRESETS) as CameraPresetId[];
      if (key >= "1" && key <= String(ids.length)) {
        event.preventDefault();
        command({ type: "preset", preset: ids[Number(key) - 1] });
        return;
      }
      if (key === "r") { event.preventDefault(); command("reset"); return; }
      if (key === "f") { event.preventDefault(); command("focus-target"); return; }
      const pose = motion.getIntent();
      const step = 0.095;
      if (key === "arrowleft" || key === "a") pose.azimuth -= step;
      else if (key === "arrowright" || key === "d") pose.azimuth += step;
      else if (key === "arrowup" || key === "w") {
        if (event.shiftKey) pose.target.z -= 1.1;
        else pose.polar -= step;
      } else if (key === "arrowdown" || key === "s") {
        if (event.shiftKey) pose.target.z += 1.1;
        else pose.polar += step;
      } else if (key === "+" || key === "=") {
        pose.distance *= 0.87; pose.zoom *= 1.13;
      } else if (key === "-" || key === "_") {
        pose.distance *= 1.13; pose.zoom /= 1.13;
      } else return;
      event.preventDefault();
      manual();
      writeInput(pose);
      if (reducedMotion()) motion.snap(pose, constraints(r.preset));
    };

    const oldCursor = gl.domElement.style.cursor;
    const oldTabIndex = gl.domElement.tabIndex;
    gl.domElement.tabIndex = 0;
    gl.domElement.style.cursor = "grab";
    gl.domElement.addEventListener(CAMERA_COMMAND_EVENT, onCommand);
    gl.domElement.addEventListener(CAMERA_EFFECT_EVENT, onEffect);
    gl.domElement.addEventListener("pointerdown", onPointerDown);
    gl.domElement.addEventListener("wheel", onWheel, { passive: true });
    gl.domElement.addEventListener("keydown", onKey);
    orbit.addEventListener("start", onStart);
    orbit.addEventListener("end", onEnd);
    gl.domElement.dataset.demoControlsReady = "true";
    values.current.onReady?.();

    return () => {
      gl.domElement.removeEventListener(CAMERA_COMMAND_EVENT, onCommand);
      gl.domElement.removeEventListener(CAMERA_EFFECT_EVENT, onEffect);
      gl.domElement.removeEventListener("pointerdown", onPointerDown);
      gl.domElement.removeEventListener("wheel", onWheel);
      gl.domElement.removeEventListener("keydown", onKey);
      orbit.removeEventListener("start", onStart);
      orbit.removeEventListener("end", onEnd);
      removeTouchGestures();
      orbit.dispose();
      gl.domElement.style.touchAction = oldTouchAction;
      gl.domElement.style.cursor = oldCursor;
      gl.domElement.tabIndex = oldTabIndex;
      delete gl.domElement.dataset.demoControlsReady;
      delete gl.domElement.dataset.cameraZoom;
      delete gl.domElement.dataset.cameraPreset;
      delete gl.domElement.dataset.cameraProjection;
      delete gl.domElement.dataset.cameraRigView;
      if (runtime.current === r) runtime.current = null;
      set({ camera: originalCamera.current });
    };
  }, [gl, set, renderScene, perspective, ortho]);

  useEffect(() => {
    const r = runtime.current;
    if (r && r.preset !== preset) r.applyPreset(preset);
  }, [preset]);
  useEffect(() => {
    if (runtime.current) runtime.current.intensity = shakeIntensity;
  }, [shakeIntensity]);
  useEffect(() => {
    if (runtime.current) runtime.current.autoOrbit = autoOrbit;
  }, [autoOrbit]);

  // Subtle focal centering when an explicit new target point is selected:
  useEffect(() => {
    if (!selectedTarget?.point) return;
    const r = runtime.current;
    if (!r || r.dragging || r.inspection || r.touchInput) return;
    const p = selectedTarget.point;
    const last = lastSelectedPoint.current;
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < 0.25) return;
    lastSelectedPoint.current = [p[0], p[1], p[2]];
    // Shift target position with gentle damping; preserve user zoom distance completely.
    const current = r.motion.getIntent();
    const target = clampFocus(pointVector(p), values.current.targetBounds);
    const goal: CameraPose = {
      ...current,
      target,
      distance: r.userDistance || current.distance,
      zoom: r.userZoom || current.zoom,
    };
    r.orbit.target.copy(goal.target);
    setPoseOnCamera(r.orbit.object as ViewCamera, goal);
    r.orbit.update();
    r.motion.setIntent(goal);
  }, [selectedTarget]);

  // Run before gameplay/actor readers. This is the ONLY per-frame commit
  // of the visible camera transform, zoom, and orientation.
  useFrame((_, delta) => {
    const r = runtime.current;
    if (!r) return;
    const now = performance.now();
    const aspect = values.current.width / Math.max(1, values.current.height);
    const normalLimits = sceneZoomLimits(values.current.targetBounds, aspect,
      values.current.zoomLimits);
    const limits = r.inspection ? inspectionLimits(normalLimits) : normalLimits;
    const constraints: CameraMotionConstraints = {
      bounds: values.current.targetBounds,
      obstacles: r.inspection
        ? values.current.obstacles.filter(obstacle => obstacle.blocksView !== false)
        : values.current.obstacles,
      limits, minPolar: POLAR_MIN, maxPolar: r.inspection ? 1.72 : polarMaximum(r.preset),
    };
    r.orbit.minDistance = limits.minDistance;
    r.orbit.maxDistance = limits.maxDistance;
    r.orbit.minZoom = limits.minOrthoZoom;
    r.orbit.maxZoom = limits.maxOrthoZoom;
    r.orbit.maxPolarAngle = constraints.maxPolar;

    if (r.queuedProjection) {
      const next = r.queuedProjection;
      r.queuedProjection = null;
      if (next !== r.projection) {
        const wasPerspective = r.projection === "perspective";
        r.motion.reproject(pose => wasPerspective
          ? { ...pose, zoom: orthoZoomForPerspectiveDistance(pose.distance) }
          : { ...pose, distance: perspectiveDistanceForOrthoZoom(pose.zoom) });
        r.projection = next;
        r.camera = next === "perspective" ? perspective : ortho;
        r.orbit.object = next === "perspective" ? r.inputPerspective : r.inputOrtho;
        set({ camera: r.camera });
        const p = r.motion.getIntent();
        r.orbit.target.copy(p.target);
        setPoseOnCamera(r.orbit.object as ViewCamera, sanitizePose(p, constraints));
        r.orbit.update();
      }
      if (r.queuedPose) {
        const p = sanitizePose(r.queuedPose, constraints);
        r.queuedPose = null;
        r.orbit.target.copy(p.target);
        setPoseOnCamera(r.orbit.object as ViewCamera, p);
        r.orbit.update();
        r.motion.setIntent(p);
        r.userDistance = p.distance;
        r.userZoom = p.zoom;
      }
    }

    const isManualActive = r.inspection || r.dragging || now < r.manualUntil;

    // Gentle auto-orbit after long idle:
    if (r.autoOrbit && now - r.lastInput >= 6500 && !r.director.following && !isManualActive) {
      const p = r.motion.getIntent();
      p.azimuth += Math.min(0.25, Math.max(0, delta)) * 0.065;
      r.orbit.target.copy(p.target);
      setPoseOnCamera(r.orbit.object as ViewCamera, p);
      r.orbit.update();
    }

    // Read user input camera and synchronize intent:
    const input = cameraPose(r.orbit.object as ViewCamera, r.orbit.target, r.inputOrtho.zoom);
    const bounded = sanitizePose(input, constraints);
    if (input.target.distanceToSquared(bounded.target) > 1e-10 ||
        Math.abs(input.distance - bounded.distance) > 1e-6 ||
        Math.abs(input.zoom - bounded.zoom) > 1e-6 ||
        Math.abs(input.polar - bounded.polar) > 1e-6) {
      r.orbit.target.copy(bounded.target);
      setPoseOnCamera(r.orbit.object as ViewCamera, bounded);
      r.orbit.update();
    }
    r.motion.setIntent(bounded);
    if (isManualActive) {
      r.userDistance = bounded.distance;
      r.userZoom = bounded.zoom;
    }

    // Gentle idle recentering towards building centroid after 6.5s of no interaction:
    if (!r.touchInput && !isManualActive && !r.director.following && now - r.lastInput >= 6500) {
      const sceneFocusVec = pointVector(values.current.sceneFocus);
      if (bounded.target.distanceTo(sceneFocusVec) > 0.4) {
        const ease = dampFactor(delta, 0.45);
        bounded.target.lerp(sceneFocusVec, ease);
        r.orbit.target.copy(bounded.target);
        setPoseOnCamera(r.orbit.object as ViewCamera, bounded);
        r.orbit.update();
        r.motion.setIntent(bounded);
      }
    }

    // Subtle, temporary cinematic offset from director during destruction:
    let cinematicOffset: Vector3 | null = null;
    if (!isManualActive) {
      cinematicOffset = r.director.updateOffset(bounded.target, now, delta);
    } else {
      r.director.interrupt();
      cinematicOffset = r.director.updateOffset(bounded.target, now, delta);
    }

    const reduce = r.reducedMotion();
    const frame = r.motion.advance(delta, constraints, cinematicOffset, reduce);

    // Presentation-only line-of-sight guard prevents machine arms from blocking the view:
    // During precise inspection, camera intent wins over cinematic rig avoidance.
    // The neighbouring district obstacle constraints remain active.
    const clearView = r.inspection || (r.touchInput && isManualActive)
      ? { position: frame.position, azimuth: frame.pose.azimuth, polar: frame.pose.polar, hasClearRoute: true, obstructed: false }
      : r.rigGuard.resolve(renderScene, frame.pose.target, frame.position, delta,
          constraints.minPolar, constraints.maxPolar);
    r.presentedPose = {
      ...frame.pose, target: frame.pose.target.clone(),
      azimuth: clearView.azimuth, polar: clearView.polar,
    };
    r.camera.position.copy(resolveObstructions(
      frame.pose.target, clearView.position, constraints.obstacles,
    ));
    r.camera.userData.labViewTarget = frame.pose.target;
    r.camera.lookAt(frame.pose.target);
    if (r.camera === ortho) {
      ortho.zoom = frame.pose.zoom;
      ortho.updateProjectionMatrix();
    }
    r.camera.updateMatrixWorld();

    // Subtle, bounded view-space shake overlay:
    const [sx, sy] = r.director.shake(delta, r.intensity, reduce);
    if (sx || sy) {
      _shakeRight.setFromMatrixColumn(r.camera.matrixWorld, 0);
      _shakeUp.setFromMatrixColumn(r.camera.matrixWorld, 1);
      r.camera.position.addScaledVector(_shakeRight, sx).addScaledVector(_shakeUp, sy);
      r.camera.lookAt(frame.pose.target);
      r.camera.updateMatrixWorld();
    }
    gl.domElement.dataset.cameraZoom =
      (r.projection === "orthographic" ? frame.pose.zoom : frame.pose.distance).toFixed(2);
    gl.domElement.dataset.cameraRigView = !clearView.hasClearRoute
      ? "blocked" : clearView.obstructed ? "corrected" : "clear";
    gl.domElement.dataset.cameraPreset = r.preset;
    gl.domElement.dataset.cameraProjection = r.projection;
  }, -1);
  return null;
}
