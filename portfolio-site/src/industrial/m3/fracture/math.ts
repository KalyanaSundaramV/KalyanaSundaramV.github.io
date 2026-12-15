import { Euler, Quaternion, Vector3 } from "three";
import type { FracturePart, Vec3 } from "./types";

export const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, x));
export function hash(seed: string | number): number {
  const text = String(seed);
  let x = 2166136261;
  for (let i = 0; i < text.length; i++) {
    x ^= text.charCodeAt(i);
    x = Math.imul(x, 16777619);
  }
  x ^= x >>> 16;
  x = Math.imul(x, 2246822507);
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}
export function worldToLocal(part: FracturePart, world: Vec3): Vec3 {
  const rotation = new Quaternion().setFromEuler(new Euler(...part.rotation));
  const p = new Vector3(...world).sub(new Vector3(...part.position))
    .applyQuaternion(rotation.invert());
  return [p.x, p.y, p.z];
}
export function worldDirToLocal(part: FracturePart, direction: Vec3): Vec3 {
  const rotation = new Quaternion().setFromEuler(new Euler(...part.rotation)).invert();
  const p = new Vector3(...direction).applyQuaternion(rotation);
  return [p.x, p.y, p.z];
}
export function localToWorld(part: FracturePart, local: Vec3): Vec3 {
  const rotation = new Quaternion().setFromEuler(new Euler(...part.rotation));
  const p = new Vector3(...local).applyQuaternion(rotation).add(new Vector3(...part.position));
  return [p.x, p.y, p.z];
}
export function vecLocal(u: number, v: number, depth: number,
  axes: { u: 0 | 1 | 2; v: 0 | 1 | 2; thickness: 0 | 1 | 2 }): Vec3 {
  const xyz: Vec3 = [0, 0, 0];
  xyz[axes.u] = u;
  xyz[axes.v] = v;
  xyz[axes.thickness] = depth;
  return xyz;
}
export function area2(points: readonly [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}
export function centroid2(points: readonly [number, number][]): [number, number] {
  let sum = 0, x = 0, y = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const z = a[0] * b[1] - b[0] * a[1];
    sum += z; x += (a[0] + b[0]) * z; y += (a[1] + b[1]) * z;
  }
  return Math.abs(sum) < 1e-8 ? [points[0][0], points[0][1]]
    : [x / (3 * sum), y / (3 * sum)];
}
