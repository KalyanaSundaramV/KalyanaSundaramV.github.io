/**
 * Two-dimensional convex clipping for district art meshes.
 *
 * Visual-only: this never moves or modifies road/lane/walking graph points.
 * Polygon coordinates are (X,Z), with counter-clockwise winding. Elevation
 * is interpolated for split mesh vertices, not used for footprint ownership.
 */
import type { XYZ } from "./roadGraph";

export type XZPolygon = readonly (readonly [number, number])[];
export type ClippedVertex = readonly [number, number, number];

const EPS = 1e-7;
const area = (vertices: readonly (readonly [number, number])[]) =>
  vertices.reduce((sum, p, i) => {
    const q = vertices[(i + 1) % vertices.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0) * .5;

export function polygonArea(poly: XZPolygon): number {
  return area(poly);
}

export function convexHull(points: XZPolygon): [number, number][] {
  const ordered = points.map(p => [p[0], p[1]] as [number, number])
    .sort((a,b) => a[0] - b[0] || a[1] - b[1])
    .filter((p,i,all) => i === 0 ||
      Math.abs(p[0]-all[i-1][0]) > EPS || Math.abs(p[1]-all[i-1][1]) > EPS);
  if (ordered.length < 3) return ordered;
  const cross = (a: readonly number[], b: readonly number[], c: readonly number[]) =>
    (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const lower: [number,number][] = [], upper: [number,number][] = [];
  for (const p of ordered) {
    while (lower.length >= 2 && cross(lower[lower.length-2], lower[lower.length-1], p) <= EPS)
      lower.pop();
    lower.push(p);
  }
  for (let i = ordered.length-1; i >= 0; i--) {
    const p = ordered[i];
    while (upper.length >= 2 && cross(upper[upper.length-2], upper[upper.length-1], p) <= EPS)
      upper.pop();
    upper.push(p);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

function area3(poly: readonly ClippedVertex[]): number {
  return area(poly.map(p=>[p[0],p[2]] as const));
}
function valid(poly: ClippedVertex[]): ClippedVertex[] {
  // Remove neighboring duplicate clipping vertices to avoid zero-area triangles.
  const clean: ClippedVertex[] = [];
  for (const p of poly) {
    const last=clean[clean.length-1];
    if (!last || Math.hypot(p[0]-last[0], p[2]-last[2]) > EPS) clean.push(p);
  }
  if (clean.length > 1 &&
    Math.hypot(clean[0][0]-clean[clean.length-1][0],
      clean[0][2]-clean[clean.length-1][2]) < EPS) clean.pop();
  return clean.length >= 3 && Math.abs(area3(clean)) > 1e-8 ? clean : [];
}
function halfPlane(poly: readonly ClippedVertex[], a: readonly number[],
  b: readonly number[], keepInside: boolean): ClippedVertex[] {
  const distance=(v:ClippedVertex)=>
    (b[0]-a[0])*(v[2]-a[1])-(b[1]-a[1])*(v[0]-a[0]);
  const output:ClippedVertex[]=[];
  for(let i=0;i<poly.length;i++){
    const p=poly[i], q=poly[(i+1)%poly.length];
    const dp=distance(p),dq=distance(q);
    const pIn=keepInside ? dp>=-EPS : dp<=EPS;
    const qIn=keepInside ? dq>=-EPS : dq<=EPS;
    if(pIn)output.push(p);
    if(pIn !== qIn && Math.abs(dp-dq)>EPS){
      const t=dp/(dp-dq);
      output.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,
        p[2]+(q[2]-p[2])*t]);
    }
  }
  return valid(output);
}

export function insideConvex(poly: readonly ClippedVertex[],
  boundary: XZPolygon): ClippedVertex[] {
  let current=valid([...poly]);
  for(let i=0;i<boundary.length&&current.length;i++){
    current=halfPlane(current,boundary[i],boundary[(i+1)%boundary.length],true);
  }
  return current;
}

export function outsideConvex(poly: readonly ClippedVertex[],
  boundary: XZPolygon): ClippedVertex[][] {
  let current=valid([...poly]);
  const outside:ClippedVertex[][]=[];
  for(let i=0;i<boundary.length&&current.length;i++){
    const a=boundary[i],b=boundary[(i+1)%boundary.length];
    const piece=halfPlane(current,a,b,false);
    if(piece.length)outside.push(piece);
    current=halfPlane(current,a,b,true);
  }
  return outside;
}

export interface FootprintRegion {
  polygon: XZPolygon;
  minX: number;maxX: number;minZ: number;maxZ: number;
}
export function region(poly: XZPolygon): FootprintRegion {
  if(poly.length<3 || polygonArea(poly)<EPS)throw Error("Invalid CCW district footprint");
  return {
    polygon:poly,
    minX:Math.min(...poly.map(p=>p[0])),maxX:Math.max(...poly.map(p=>p[0])),
    minZ:Math.min(...poly.map(p=>p[1])),maxZ:Math.max(...poly.map(p=>p[1])),
  };
}
function overlaps(poly:readonly ClippedVertex[],block:FootprintRegion):boolean{
  // Bounding-box prefilter; actual area exclusion uses exact convex clipping.
  return Math.max(...poly.map(p=>p[0]))>block.minX+EPS &&
    Math.min(...poly.map(p=>p[0]))<block.maxX-EPS &&
    Math.max(...poly.map(p=>p[2]))>block.minZ+EPS &&
    Math.min(...poly.map(p=>p[2]))<block.maxZ-EPS;
}
export function subtractRegions(poly: readonly ClippedVertex[],
  blockers: readonly FootprintRegion[]): ClippedVertex[][] {
  let pieces:ClippedVertex[][]=[valid([...poly])].filter(p=>p.length>0);
  for(const b of blockers){
    const next:ClippedVertex[][]=[];
    for(const piece of pieces){
      if(!overlaps(piece,b)){next.push(piece);continue;}
      next.push(...outsideConvex(piece,b.polygon));
    }
    pieces=next;
    if(!pieces.length)break;
  }
  return pieces;
}

/** Clip a vertical curb segment in the XZ plane; never flatten its Y extent. */
export function subtractSegment(a:XYZ,b:XYZ,regions:readonly FootprintRegion[]){
  let spans:[number,number][]=[[0,1]];
  for(const block of regions){
    const interval=segmentInsideConvex(a,b,block.polygon);
    if(!interval)continue;
    const next:[number,number][]=[];
    for(const [lo,hi] of spans){
      if(interval[0]>lo+EPS)next.push([lo,Math.min(hi,interval[0])]);
      if(interval[1]<hi-EPS)next.push([Math.max(lo,interval[1]),hi]);
    }
    spans=next.filter(([lo,hi])=>hi-lo>EPS);
    if(!spans.length)break;
  }
  return spans.map(([lo,hi])=>[
    [a[0]+(b[0]-a[0])*lo,a[1]+(b[1]-a[1])*lo,a[2]+(b[2]-a[2])*lo],
    [a[0]+(b[0]-a[0])*hi,a[1]+(b[1]-a[1])*hi,a[2]+(b[2]-a[2])*hi],
  ] as [XYZ,XYZ]);
}
function segmentInsideConvex(a:XYZ,b:XYZ,poly:XZPolygon):[number,number]|null{
  let entry=0,exit=1;
  for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length];
    const vx=q[0]-p[0],vz=q[1]-p[1];
    const start=vx*(a[2]-p[1])-vz*(a[0]-p[0]);
    const delta=vx*(b[2]-a[2])-vz*(b[0]-a[0]);
    if(Math.abs(delta)<EPS){if(start< -EPS)return null;continue;}
    const t=-start/delta;
    if(delta>0)entry=Math.max(entry,t);else exit=Math.min(exit,t);
    if(entry>exit+EPS)return null;
  }
  return [Math.max(0,entry),Math.min(1,exit)];
}
