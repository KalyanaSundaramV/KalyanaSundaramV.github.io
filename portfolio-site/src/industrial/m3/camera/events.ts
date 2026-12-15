import type {
  CameraCommand, CameraEffectEvent, CameraFocusRequest, CameraPresetId,
} from "./types";

export const CAMERA_COMMAND_EVENT = "destruction-camera-command";
export const CAMERA_EFFECT_EVENT = "m3-c-camera-effect";

/** Event target is the R3F canvas; no global listeners or physics coupling. */
export function sendCameraCommand(canvas: HTMLElement | null, command: CameraCommand): void {
  canvas?.dispatchEvent(new CustomEvent<CameraCommand>(CAMERA_COMMAND_EVENT, { detail: command }));
}
export function sendCameraEffect(canvas: HTMLElement | null, event: CameraEffectEvent): void {
  canvas?.dispatchEvent(new CustomEvent<CameraEffectEvent>(CAMERA_EFFECT_EVENT, { detail: event }));
}

/** The effects worker can use this API without importing/modifying the rig. */
export function createCameraIntegrationAdapter(getCanvas: () => HTMLElement | null) {
  return {
    preset: (preset: CameraPresetId) => sendCameraCommand(getCanvas(), { type: "preset", preset }),
    zoomIn: () => sendCameraCommand(getCanvas(), "zoom-in"),
    zoomOut: () => sendCameraCommand(getCanvas(), "zoom-out"),
    reset: () => sendCameraCommand(getCanvas(), "reset"),
    focus: (request: CameraFocusRequest) =>
      sendCameraCommand(getCanvas(), { type: "focus", request }),
    focusSelected: () => sendCameraCommand(getCanvas(), "focus-target"),
    autoOrbit: (enabled: boolean) =>
      sendCameraCommand(getCanvas(), { type: "auto-orbit", enabled }),
    shakeIntensity: (intensity: number) =>
      sendCameraCommand(getCanvas(), { type: "shake-intensity", intensity }),
    emit: (event: CameraEffectEvent) => sendCameraEffect(getCanvas(), event),
  };
}
