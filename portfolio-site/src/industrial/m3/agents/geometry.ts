import type { GraphEdge, Obstacle, Point } from "./types";

export const distanceXZ = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const edgeLength = (edge: Pick<GraphEdge, "points">) =>
  edge.points.slice(1).reduce((n, p, i) => n + distanceXZ(edge.points[i], p), 0);
export function atDistance(points: readonly Point[], travel: number): { position: Point; heading: number } {
  let remaining = Math.max(0, travel);
  for (let i = 1; i < points.length; i++) {
    const from = points[i-1], to = points[i];
    const length = distanceXZ(from, to);
    if (length < 1e-7) continue;
    if (remaining <= length || i === points.length - 1) {
      const t = Math.min(1, remaining / length);
      return {
        position: [
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
          from[2] + (to[2] - from[2]) * t,
        ],
        heading: Math.atan2(to[0] - from[0], to[2] - from[2]),
      };
    }
    remaining -= length;
  }
  return { position: points[0] ?? [0, 0, 0], heading: 0 };
}
export const lerpAngle = (a: number, b: number, t: number) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.max(0, Math.min(1, t));
export function withinObstacle(p: Point, obstacle: Obstacle, margin = 0): boolean {
  return p[0] >= obstacle.minX - margin && p[0] <= obstacle.maxX + margin &&
    p[2] >= obstacle.minZ - margin && p[2] <= obstacle.maxZ + margin;
}
export function segmentHitsObstacle(from: Point, to: Point, obstacle: Obstacle, margin = 0): boolean {
  // XZ slab test, including endpoints; no teleport through thin walls.
  const minX = obstacle.minX - margin, maxX = obstacle.maxX + margin;
  const minZ = obstacle.minZ - margin, maxZ = obstacle.maxZ + margin;
  let entry = 0, exit = 1;
  for (const [p, d, min, max] of [
    [from[0], to[0] - from[0], minX, maxX],
    [from[2], to[2] - from[2], minZ, maxZ],
  ]) {
    if (Math.abs(d) < 1e-10) {
      if (p < min || p > max) return false;
    } else {
      const a = (min - p) / d, b = (max - p) / d;
      entry = Math.max(entry, Math.min(a,b));
      exit = Math.min(exit, Math.max(a,b));
      if (exit < entry) return false;
    }
  }
  return true;
}
export function edgeHitsObstacle(edge: GraphEdge, obstacle: Obstacle, radius: number): boolean {
  return edge.points.some(p => withinObstacle(p, obstacle, radius)) ||
    edge.points.slice(1).some((p,i) => segmentHitsObstacle(edge.points[i], p, obstacle, radius));
}
export function nearestPointDistance(p: Point, edge: GraphEdge): number {
  let best = Infinity;
  for (let i = 1; i < edge.points.length; i++) {
    const a = edge.points[i-1], b = edge.points[i];
    const dx = b[0]-a[0], dz=b[2]-a[2];
    const t = Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[2]-a[2])*dz)/(dx*dx+dz*dz || 1)));
    best = Math.min(best,Math.hypot(p[0]-a[0]-dx*t,p[2]-a[2]-dz*t));
  }
  return best;
}
export function stableUnit(id: string): number {
  let h = 2166136261;
  for (const char of id) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}

/** Cubic world-space turn connector with matched inlet/outlet tangents.
 * Inputs MUST be two continuous graph endpoints in metres (no hidden teleport).
 */
export function curvedConnector(
  from:Point, incoming:Point, to:Point, outgoing:Point, samples=9
):Point[]{
  const gap=distanceXZ(from,to);
  const normalized=(v:Point):[number,number]=>{
    const d=Math.hypot(v[0],v[2])||1;
    return [v[0]/d,v[2]/d];
  };
  const a=normalized(incoming),b=normalized(outgoing);
  const reach=Math.min(3.0,Math.max(.24,gap*.42));
  const c1:Point=[from[0]+a[0]*reach,from[1],from[2]+a[1]*reach];
  const c2:Point=[to[0]-b[0]*reach,to[1],to[2]-b[1]*reach];
  const count=Math.max(4,Math.floor(samples));
  return Array.from({length:count+1},(_,i):Point=>{
    const t=i/count,u=1-t;
    return [
      u*u*u*from[0]+3*u*u*t*c1[0]+3*u*t*t*c2[0]+t*t*t*to[0],
      u*from[1]+t*to[1],
      u*u*u*from[2]+3*u*u*t*c1[2]+3*u*t*t*c2[2]+t*t*t*to[2]
    ];
  });
}
