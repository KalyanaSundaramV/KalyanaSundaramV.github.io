import type { BuildingPartSpec, EnvironmentProp, ScenePreset } from "@/lib/destruction";
import type { CameraBounds, CameraObstacle, CameraPoint, CameraZoomLimits } from "./types";

export type CameraSceneConfig = {
  sceneFocus: CameraPoint;
  targetBounds: CameraBounds;
  obstacles: CameraObstacle[];
  zoomLimits?: CameraZoomLimits;
};

function boundsOfParts(parts: readonly BuildingPartSpec[]): CameraBounds {
  if (!parts.length) throw new Error("Camera bounds require at least one hero building part");
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) {
    for (let axis = 0; axis < 3; axis++) {
      const radius = part.scale[axis] / 2;
      min[axis] = Math.min(min[axis], part.position[axis] - radius);
      max[axis] = Math.max(max[axis], part.position[axis] + radius);
    }
  }
  return { min: min as unknown as CameraPoint, max: max as unknown as CameraPoint };
}

/**
 * Adapter reads existing scene geometry definitions. No city, support graph or
 * Rapier source changes. Recompute on scene switch; never every render frame.
 */
export function cameraSceneFromExistingWorld(
  scene: ScenePreset,
  parts: readonly BuildingPartSpec[],
  props: readonly EnvironmentProp[],
): CameraSceneConfig {
  const targetBounds = boundsOfParts(parts);
  const top = targetBounds.max[1];
  const height = top - targetBounds.min[1];
  const sceneFocus: CameraPoint = [
    (targetBounds.min[0] + targetBounds.max[0]) * 0.5,
    Math.max(2.8, top * (height > 22 ? 0.44 : 0.46)),
    (targetBounds.min[2] + targetBounds.max[2]) * 0.5,
  ];
  const obstacles: CameraObstacle[] = [{ bounds: targetBounds, blocksView: false }];
  for (const prop of props) {
    if (prop.kind !== "building") continue;
    const dx = prop.position[0] - sceneFocus[0];
    const dz = prop.position[2] - sceneFocus[2];
    if (Math.hypot(dx, dz) > 48) continue;
    // Rotated block footprint is approximated conservatively (fast AABB).
    const angle = prop.rotation ?? 0;
    const hx = (Math.abs(Math.cos(angle)) * prop.scale[0] +
                Math.abs(Math.sin(angle)) * prop.scale[2]) / 2;
    const hz = (Math.abs(Math.sin(angle)) * prop.scale[0] +
                Math.abs(Math.cos(angle)) * prop.scale[2]) / 2;
    obstacles.push({
      bounds: {
        min: [prop.position[0] - hx, prop.position[1] - prop.scale[1] / 2,
              prop.position[2] - hz],
        max: [prop.position[0] + hx, prop.position[1] + prop.scale[1] / 2,
              prop.position[2] + hz],
      },
      blocksView: true,
    });
  }
  const zoomLimits: CameraZoomLimits | undefined =
    height > 22
      ? {
          minDistance: 18,
          maxDistance: Math.max(92, Math.round(height * 2.55)),
          minOrthoZoom: 0.42,
          maxOrthoZoom: 2.4,
        }
      : undefined;
  // The same bounds contract is used for all five existing scene choices.
  void scene;
  return zoomLimits
    ? { sceneFocus, targetBounds, obstacles, zoomLimits }
    : { sceneFocus, targetBounds, obstacles };
}
