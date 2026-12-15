import type { DebrisShape, Vec3 } from "./types";

/** Shared unit convex meshes, rendered once per shape/instanced for active & passive debris. */
const shapes: Record<DebrisShape, { vertices: Vec3[]; faces: number[][] }> = {
  wedge: {
    vertices: [
      [-0.53, -0.44, -0.4], [0.52, -0.40, -0.39], [-0.12, 0.50, -0.35],
      [-0.52, -0.43, 0.42], [0.55, -0.45, 0.43], [-0.16, 0.42, 0.39],
    ],
    faces: [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1],
      [1, 4, 5, 2], [2, 5, 3, 0]],
  },
  splinter: {
    vertices: [
      [-0.57, -0.15, -0.14], [0.59, -0.12, -0.10],
      [0.49, 0.14, -0.04], [-0.44, 0.18, -0.09],
      [-0.52, -0.16, 0.17], [0.54, -0.11, 0.14],
      [0.45, 0.15, 0.18], [-0.46, 0.20, 0.10],
    ],
    faces: [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1],
      [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]],
  },
  shard: {
    vertices: [
      [-0.59, -0.38, -0.07], [0.76, -0.35, -0.07],
      [0.12, 0.66, 0.04], [-0.13, 0.07, 0.23],
    ],
    faces: [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]],
  },
  /** Irregular angular broken masonry/brick/concrete chunk (non-pyramidal convex block). */
  chunk: {
    vertices: [
      [-0.54, -0.34, -0.42], [0.46, -0.36, -0.46], [0.58, -0.30, 0.18],
      [0.14, -0.38, 0.52], [-0.48, -0.32, 0.36],
      [-0.44, 0.32, -0.34], [0.36, 0.38, -0.30], [0.42, 0.26, 0.26],
      [-0.08, 0.36, 0.44], [-0.46, 0.24, 0.16],
    ],
    faces: [
      [0, 1, 2, 3, 4],
      [5, 9, 8, 7, 6],
      [0, 5, 6, 1],
      [1, 6, 7, 2],
      [2, 7, 8, 3],
      [3, 8, 9, 4],
      [4, 9, 5, 0],
    ],
  },
  /** Flat angular broken concrete/roof slab chunk with jagged irregular perimeter. */
  slab: {
    vertices: [
      [-0.64, -0.20, -0.48], [0.34, -0.22, -0.58], [0.68, -0.18, -0.06],
      [0.44, -0.21, 0.56], [-0.38, -0.19, 0.52],
      [-0.58, 0.20, -0.42], [0.28, 0.22, -0.50], [0.62, 0.17, 0.02],
      [0.36, 0.21, 0.48], [-0.44, 0.19, 0.44],
    ],
    faces: [
      [0, 1, 2, 3, 4],
      [5, 9, 8, 7, 6],
      [0, 5, 6, 1],
      [1, 6, 7, 2],
      [2, 7, 8, 3],
      [3, 8, 9, 4],
      [4, 9, 5, 0],
    ],
  },
};

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
/** Triangles guaranteed facing out for all shapes (Rapier hull and shading agree). */
export function debrisShapeTriangles(shape: DebrisShape): [Vec3, Vec3, Vec3][] {
  const { vertices, faces } = shapes[shape];
  const center: Vec3 = [0, 0, 0];
  for (const vertex of vertices) for (let i = 0; i < 3; i++) center[i] += vertex[i] / vertices.length;
  const triangles: [Vec3, Vec3, Vec3][] = [];
  for (const face of faces) {
    for (let k = 1; k < face.length - 1; k++) {
      const a = vertices[face[0]], b = vertices[face[k]], c = vertices[face[k + 1]];
      const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
      const toward: Vec3 = [
        (a[0] + b[0] + c[0]) / 3 - center[0],
        (a[1] + b[1] + c[1]) / 3 - center[1],
        (a[2] + b[2] + c[2]) / 3 - center[2],
      ];
      const outward = n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] > 0;
      triangles.push(outward ? [a, b, c] : [a, c, b]);
    }
  }
  return triangles;
}
export function debrisShapeVolume(shape: DebrisShape): number {
  const signed = debrisShapeTriangles(shape).reduce((sum, [a, b, c]) =>
    sum + (a[0] * (b[1] * c[2] - b[2] * c[1])
    + a[1] * (b[2] * c[0] - b[0] * c[2])
    + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
  return Math.abs(signed);
}
