import type { M3Vec3, VehicleKind } from "./types";

export interface VehicleSpec {
  kind: VehicleKind;
  path: string;
  /** GLB object coordinate system: +X forward, +Y up, +Z left, wheels omitted */
  length: number;
  height: number;
  width: number;
  wheelRadius: number;
  wheelX: number;
  wheelZ: number;
  axleY: number;
}

export const VEHICLE_CATALOG: Record<VehicleKind, VehicleSpec> = {
  car: { kind: "car", path: "/industrial/m3/assets/car.glb", length: 4.4, height: 1.63, width: 1.82, wheelRadius: .36, wheelX: 1.35, wheelZ: .83, axleY: .36 },
  van: { kind: "van", path: "/industrial/m3/assets/van.glb", length: 5.25, height: 2.24, width: 2.03, wheelRadius: .43, wheelX: 1.73, wheelZ: .94, axleY: .43 },
  truck: { kind: "truck", path: "/industrial/m3/assets/truck.glb", length: 7.1, height: 2.77, width: 2.31, wheelRadius: .47, wheelX: 2.27, wheelZ: 1.06, axleY: .47 },
  utility: { kind: "utility", path: "/industrial/m3/assets/utility.glb", length: 4.75, height: 1.98, width: 2.02, wheelRadius: .43, wheelX: 1.55, wheelZ: .93, axleY: .43 },
};

export function hashVehicleId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Map existing diorama props to recognizable silhouettes without changing route setup. */
export function classifyVehicle(id: string, dimensions: M3Vec3): VehicleKind {
  const length = dimensions[0];
  if (length >= 2.20) return "truck";
  if (length >= 1.84) return "van";
  return hashVehicleId(id) % 7 === 0 ? "utility" : "car";
}

export function vehicleScale(kind: VehicleKind, dimensions: M3Vec3): M3Vec3 {
  const def = VEHICLE_CATALOG[kind];
  return [dimensions[0] / def.length, dimensions[1] / def.height, dimensions[2] / def.width];
}

/** Pure LOD helper: account for traffic and hero camera distances. */
export function vehicleLOD(distance: number, bias = 0): 0 | 1 | 2 {
  const d = Math.max(0, distance + bias);
  return d < 26 ? 0 : d < 48 ? 1 : 2;
}

/** Skip teleport/wrap motions so axle rotation never spikes. */
export function wheelDelta(distanceMeters: number, radiusMeters: number, frameSeconds: number): number {
  if (!Number.isFinite(distanceMeters) || !Number.isFinite(radiusMeters) || radiusMeters <= 0 ||
      !Number.isFinite(frameSeconds) || frameSeconds <= 0 ||
      distanceMeters > Math.max(1.6, 28 * frameSeconds)) return 0;
  return distanceMeters / radiusMeters;
}
