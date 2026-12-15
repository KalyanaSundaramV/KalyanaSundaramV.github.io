import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { MathUtils, type OrthographicCamera, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { EnvironmentCameraPreset } from "./types";

const CAMERA_COMMAND_EVENT = "destruction-camera-command";
const READY_EVENT = "destruction-scroll-world-ready";

/**
 * Optional camera adapter for configured scenes. Industrial Block keeps the
 * existing CameraRig + BuildingOrbitController. Controls are cleaned up when
 * a new keyed scene mounts, avoiding duplicate wheel/pointer listeners.
 */
export function EnvironmentCamera({
  preset, onReady,
}: { preset: EnvironmentCameraPreset; onReady?: () => void }) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const ortho = camera as OrthographicCamera;
    ortho.near = preset.near;
    ortho.far = preset.far;
    ortho.position.set(...preset.overview.position);
    ortho.zoom = preset.overview.zoom;
    ortho.lookAt(new Vector3(...preset.overview.target));
    ortho.updateProjectionMatrix();
    const controls = new OrbitControls(camera, gl.domElement);
    controls.target.set(...preset.overview.target);
    controls.minZoom = 5.5;
    controls.maxZoom = 65;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.zoomToCursor = true;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.minPolarAngle = 0.48;
    controls.maxPolarAngle = 1.42;
    controls.update();
    gl.domElement.dataset.demoControlsReady = "true";
    const reset = () => {
      ortho.position.set(...preset.focus.position);
      controls.target.set(...preset.focus.target);
      ortho.zoom = preset.focus.zoom;
      ortho.updateProjectionMatrix();
      controls.update();
    };
    const command = (event: Event) => {
      const type = (event as CustomEvent<string>).detail;
      if (type === "reset" || type === "focus") reset();
      if (type === "zoom-in") ortho.zoom = MathUtils.clamp(ortho.zoom * 1.22, controls.minZoom, controls.maxZoom);
      if (type === "zoom-out") ortho.zoom = MathUtils.clamp(ortho.zoom / 1.22, controls.minZoom, controls.maxZoom);
      ortho.updateProjectionMatrix();
      controls.update();
    };
    const changed = () => { gl.domElement.dataset.cameraZoom = ortho.zoom.toFixed(2); };
    gl.domElement.addEventListener(CAMERA_COMMAND_EVENT, command);
    controls.addEventListener("change", changed);
    gl.domElement.dispatchEvent(new Event(READY_EVENT));
    onReady?.();
    return () => {
      gl.domElement.removeEventListener(CAMERA_COMMAND_EVENT, command);
      controls.removeEventListener("change", changed);
      controls.dispose();
      delete gl.domElement.dataset.demoControlsReady;
      delete gl.domElement.dataset.cameraZoom;
    };
  }, [camera, gl, preset, onReady]);
  return null;
}
