import { BufferGeometry, Float32BufferAttribute } from "three";
import type { DebrisShape } from "./types";
import { debrisShapeTriangles } from "./debrisShapes";
import { hash } from "./math";

/** Flat faces, correct outward normals, complete UVs, and subtle per-face mineral shading. */
export function createDebrisGeometry(shape: DebrisShape): BufferGeometry {
  const triangles = debrisShapeTriangles(shape);
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [];
  for (let t = 0; t < triangles.length; t++) {
    const [a, b, c] = triangles[t];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const major = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
    const uvAxes = major === 0 ? [1, 2] : major === 1 ? [0, 2] : [0, 1];
    // Subtle mineral facet variation: exposed fracture planes vary slightly in
    // luminance and warmth so instanced rubble piles avoid a cloned plastic look.
    const upBias = major === 1 ? 0.05 : -0.02;
    const tone = 0.84 + hash(`${shape}:face:${t}`) * 0.20 + upBias;
    const r = Math.min(1.06, tone * 1.02);
    const g = Math.min(1.04, tone * 0.99);
    const bl = Math.min(1.02, tone * 0.95);
    for (const p of [a, b, c]) {
      positions.push(p[0], p[1], p[2]);
      uvs.push(p[uvAxes[0]] * 2, p[uvAxes[1]] * 2);
      colors.push(r, g, bl);
    }
  }
  const geom = new BufferGeometry();
  geom.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geom.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geom.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}
