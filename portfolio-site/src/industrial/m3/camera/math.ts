import { Box3, MathUtils, Ray, Vector3 } from "three";
import type { CameraBounds, CameraObstacle, CameraPoint, CameraZoomLimits } from "./types";
import { CAMERA_FOV_DEGREES, ORTHOGRAPHIC_VERTICAL_SPAN } from "./presets";

export const clamp = MathUtils.clamp;
export function pointVector(point: CameraPoint): Vector3 {
  return new Vector3(point[0], point[1], point[2]);
}
export function vectorPoint(vector: Vector3): CameraPoint {
  return [vector.x, vector.y, vector.z];
}
export function dampFactor(dt: number, speed = 5): number {
  return 1 - Math.exp(-Math.min(Math.max(dt, 0), 0.25) * speed);
}
export function shortestAngle(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
export function lerpAngle(from: number, to: number, factor: number): number {
  return from + shortestAngle(from, to) * factor;
}
export function clampFocus(point: Vector3, bounds: CameraBounds, padding = 16): Vector3 {
  return point.set(
    clamp(point.x, bounds.min[0] - padding, bounds.max[0] + padding),
    clamp(point.y, Math.max(0.75, bounds.min[1]), Math.max(1, bounds.max[1] + 4)),
    clamp(point.z, bounds.min[2] - padding, bounds.max[2] + padding),
  );
}
export function boxFor(bounds: CameraBounds, padding = 0): Box3 {
  return new Box3(pointVector(bounds.min), pointVector(bounds.max)).expandByScalar(padding);
}
export function perspectiveDistanceForOrthoZoom(zoom: number): number {
  return ORTHOGRAPHIC_VERTICAL_SPAN /
    (2 * Math.max(zoom, 0.01) * Math.tan(MathUtils.degToRad(CAMERA_FOV_DEGREES) / 2));
}
export function orthoZoomForPerspectiveDistance(distance: number): number {
  return ORTHOGRAPHIC_VERTICAL_SPAN /
    (2 * Math.max(distance, 0.01) * Math.tan(MathUtils.degToRad(CAMERA_FOV_DEGREES) / 2));
}
export function clampZoom(
  projection: "perspective" | "orthographic",
  value: number,
  limits: CameraZoomLimits,
): number {
  return projection === "perspective"
    ? clamp(value, limits.minDistance, limits.maxDistance)
    : clamp(value, limits.minOrthoZoom, limits.maxOrthoZoom);
}

/**
 * Conservatively frame the bounding sphere, including tall fragments and
 * portrait canvases. This is only invoked for explicit focus requests with
 * bounds; ordinary target clicks keep their familiar readable zoom.
 */
export function fitFocusBounds(
  bounds: CameraBounds,
  aspect: number,
  limits: CameraZoomLimits,
): { distance: number; zoom: number } {
  const dx = Math.abs(bounds.max[0] - bounds.min[0]);
  const dy = Math.abs(bounds.max[1] - bounds.min[1]);
  const dz = Math.abs(bounds.max[2] - bounds.min[2]);
  const radius = Math.max(0.5, Math.hypot(dx, dy, dz) * 0.5);
  const halfVerticalFov = MathUtils.degToRad(CAMERA_FOV_DEGREES * 0.5);
  const halfFov = Math.atan(Math.tan(halfVerticalFov) * Math.min(1, Math.max(0.3, aspect)));
  const distance = radius * 1.35 / Math.sin(halfFov);
  // Vertical span is 24 / zoom; fit the 2*radius diameter with 25% breathing room.
  const zoom = ORTHOGRAPHIC_VERTICAL_SPAN / (radius * 2.5);
  return {
    distance: clamp(distance, limits.minDistance, limits.maxDistance),
    zoom: clamp(zoom, limits.minOrthoZoom, limits.maxOrthoZoom),
  };
}

/**
 * Occlusion-aware obstruction handling; preserves user zoom distance by preferring
 * vertical elevation clearance over prop roofs rather than abruptly halving camera radius.
 * Never penetrates obstacle AABBs or snaps camera into walls.
 */
export function resolveObstructions(
  focus: Vector3,
  proposed: Vector3,
  obstacles: readonly CameraObstacle[],
  minY = 1.65,
): Vector3 {
  const result = proposed.clone();
  result.y = Math.max(minY, result.y);
  const direction = result.clone().sub(focus);
  const distance = direction.length();
  if (distance < 1e-5) return result;
  direction.divideScalar(distance);
  const ray = new Ray(focus, direction);

  // Check if an obstacle is directly between focus and camera.
  // Instead of violently halving distance, smoothly lift camera elevation over the obstacle roof.
  for (const obstacle of obstacles) {
    if (obstacle.blocksView === false) continue;
    const box = boxFor(obstacle.bounds, 0.45);
    if (box.containsPoint(focus)) continue;
    const hit = ray.intersectBox(box, new Vector3());
    if (!hit) continue;
    const hitDistance = hit.distanceTo(focus);
    if (hitDistance > 2.0 && hitDistance < distance - 0.5) {
      const roofY = box.max.y + 0.95;
      if (result.y < roofY) {
        result.y = roofY;
      }
    }
  }

  // Prevent camera from sitting inside any obstacle AABB (e.g. wall/building interior).
  // Push it smoothly above the obstacle roof or out to the nearest exterior face.
  for (const obstacle of obstacles) {
    const box = boxFor(obstacle.bounds, 0.5);
    if (!box.containsPoint(result)) continue;
    if (box.containsPoint(focus)) {
      // Focus is inside (e.g. interior structural column); push camera outside
      const toward = result.clone().sub(focus);
      if (toward.lengthSq() < 1e-6) toward.set(0, 0, 1);
      toward.normalize();
      const exit = new Ray(result, toward).intersectBox(box, new Vector3());
      if (exit) result.copy(exit).addScaledVector(toward, 0.8);
      else result.y = Math.max(result.y, box.max.y + 0.8);
    } else {
      // Camera is inside a neighbouring obstacle; lift above roof if close to top, or back off
      const roofY = box.max.y + 0.8;
      if (result.y + 2.5 >= box.max.y) {
        result.y = roofY;
      } else {
        const sides = [
          { dist: Math.abs(result.x - box.min.x), axis: "x", value: box.min.x - 0.8 },
          { dist: Math.abs(result.x - box.max.x), axis: "x", value: box.max.x + 0.8 },
          { dist: Math.abs(result.z - box.min.z), axis: "z", value: box.min.z - 0.8 },
          { dist: Math.abs(result.z - box.max.z), axis: "z", value: box.max.z + 0.8 },
          { dist: Math.abs(result.y - box.max.y), axis: "y", value: roofY },
        ] as const;
        const closest = sides.reduce((a, b) => a.dist < b.dist ? a : b);
        result[closest.axis] = closest.value;
      }
    }
  }
  result.y = Math.max(minY, result.y);
  return result;
}
