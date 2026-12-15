import {
  BufferGeometry, Float32BufferAttribute, Shape, ExtrudeGeometry, Color,
} from "three";
import { offsetLine, roadElevation, tangentAt, type DistrictRoadGraph, type XYZ, type XZ } from "./roadGraph";
import type { Parcel } from "./parcels";
import {
  convexHull, insideConvex, region, subtractRegions, subtractSegment,
  type ClippedVertex, type FootprintRegion,
} from "./geometryClip";
import { districtTerrainHeight, terrainMaterialMix, noise } from "./terrainMath";
import { buildProposedIndustrialRoads } from "../procedural/proposedRoadGeometry";
const saturate=(n:number)=>Math.max(0,Math.min(1,n));

type Point = readonly [number,number,number];
function terrainColor(x:number,z:number,graph:DistrictRoadGraph):Color {
  const {variation:n,soilWeight:bare}=terrainMaterialMix(x,z,graph);
  const grass=new Color("#69775e").lerp(new Color("#839078"),saturate(n*.8));
  const soil=new Color("#887b69").lerp(new Color("#a0937c"),saturate(n));
  return grass.lerp(soil,saturate(bare)).multiplyScalar(.92+.18*n);
}
const colorCache=new Map<string,Color>();
function color(base:string,x:number,z:number,variationScale=0.16,baseMin=0.91):Color{
  let c=colorCache.get(base);
  if(!c){c=new Color(base);colorCache.set(base,c);}
  const macro=noise(x*.065+4,z*.065+19);
  const micro=noise(x*.24+31,z*.24+7);
  const weather=macro*.65+micro*.35;
  return c.clone().multiplyScalar(baseMin+weather*variationScale);
}
class Batch {
  positions:number[]=[];colors:number[]=[];uvs:number[]=[];
  private tri(a:Point,b:Point,c:Point,colors:readonly Color[],uvs?:readonly (readonly [number,number])[]){
    for(let i=0;i<3;i++){
      const p=[a,b,c][i],tone=colors[i];
      this.positions.push(p[0],p[1],p[2]);
      this.colors.push(tone.r,tone.g,tone.b);
      if(uvs){
        this.uvs.push(uvs[i][0],uvs[i][1]);
      }else{
        this.uvs.push(p[0]*.135,p[2]*.135);
      }
    }
  }
  quadColors(a:Point,b:Point,c:Point,d:Point,colors:readonly Color[],uvs?:readonly (readonly [number,number])[]){
    this.tri(a,c,b,[colors[0],colors[2],colors[1]],uvs?[uvs[0],uvs[2],uvs[1]]:undefined);
    this.tri(a,d,c,[colors[0],colors[3],colors[2]],uvs?[uvs[0],uvs[3],uvs[2]]:undefined);
  }
  polygon(poly:readonly ClippedVertex[],tone:string,roadRaise?:number,variationScale=0.16,baseMin=0.91) {
    if(poly.length<3)return;
    const points=poly.map(p=>[
      p[0],roadRaise===undefined?p[1]:roadElevation(p[0],p[2])+roadRaise,p[2],
    ] as Point);
    // XZ counter-clockwise triangles are flipped for +Y normals.
    for(let i=1;i<points.length-1;i++){
      const a=points[0],b=points[i],c=points[i+1];
      this.tri(a,c,b,[a,c,b].map(p=>color(tone,p[0],p[2],variationScale,baseMin)));
    }
  }
  quad(a:Point,b:Point,c:Point,d:Point,tone:string){
    this.quadColors(a,b,c,d,[a,b,c,d].map(p=>color(tone,p[0],p[2])));
  }
  ribbon(points:readonly XYZ[],left:number,right:number,raise:number,tone:string,
    blockers:readonly FootprintRegion[]=[],roadHeight=false,
    owned?:FootprintRegion[],variationScale=0.16,baseMin=0.91){
    const a=offsetLine(points,left),b=offsetLine(points,right);
    for(let i=1;i<points.length;i++){
      const quad:ClippedVertex[]=[
        [a[i-1][0],a[i-1][1]+raise,a[i-1][2]],
        [a[i][0],a[i][1]+raise,a[i][2]],
        [b[i][0],b[i][1]+raise,b[i][2]],
        [b[i-1][0],b[i-1][1]+raise,b[i-1][2]],
      ];
      for(const piece of subtractRegions(quad,owned?[...blockers,...owned]:blockers)){
        this.polygon(piece,tone,roadHeight?raise:undefined,variationScale,baseMin);
        if(owned)owned.push(region(piece.map(p=>[p[0],p[2]] as const)));
      }
    }
  }
  verticalEdge(points:readonly XYZ[],offset:number,low:number,high:number,
    lowTone:string,highTone:string,blockers:readonly FootprintRegion[]=[]){
    const p=offsetLine(points,offset);
    let dist=0;
    for(let i=1;i<p.length;i++){
      const a=p[i-1],b=p[i];
      const segLen=Math.hypot(b[0]-a[0],b[2]-a[2]);
      for(const [start,end] of subtractSegment(a,b,blockers)){
        const pieceLen=Math.hypot(end[0]-start[0],end[2]-start[2]);
        const u0=dist*.35;
        const u1=(dist+pieceLen)*.35;
        const p0:Point=[start[0],roadElevation(start[0],start[2])+low,start[2]];
        const p1:Point=[start[0],roadElevation(start[0],start[2])+high,start[2]];
        const p2:Point=[end[0],roadElevation(end[0],end[2])+high,end[2]];
        const p3:Point=[end[0],roadElevation(end[0],end[2])+low,end[2]];
        this.quadColors(p0,p1,p2,p3,[
          color(lowTone,p0[0],p0[2],0.12,0.92),
          color(highTone,p1[0],p1[2],0.12,0.94),
          color(highTone,p2[0],p2[2],0.12,0.94),
          color(lowTone,p3[0],p3[2],0.12,0.92),
        ],[[u0,0],[u0,1],[u1,1],[u1,0]]);
      }
      dist+=segLen;
    }
  }
  geometry(){
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(this.positions,3));
    g.setAttribute("color",new Float32BufferAttribute(this.colors,3));
    g.setAttribute("uv",new Float32BufferAttribute(this.uvs,2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
  disc(center: Point, radius: number, segments: number, outerTone: string, innerTone: string, raise = 0.024) {
    const cx = center[0], cz = center[2];
    const cy = roadElevation(cx, cz) + raise;
    const cPoint: Point = [cx, cy, cz];
    const cCol = color(innerTone, cx, cz, 0.08, 0.94);
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * radius, z0 = cz + Math.sin(a0) * radius;
      const x1 = cx + Math.cos(a1) * radius, z1 = cz + Math.sin(a1) * radius;
      const p0: Point = [x0, roadElevation(x0, z0) + raise, z0];
      const p1: Point = [x1, roadElevation(x1, z1) + raise, z1];
      this.tri(cPoint, p1, p0, [
        cCol,
        color(outerTone, x1, z1, 0.08, 0.94),
        color(outerTone, x0, z0, 0.08, 0.94),
      ], [
        [0.5, 0.5],
        [0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5],
        [0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5],
      ]);
    }
  }
  ring(center: Point, innerRadius: number, outerRadius: number, segments: number, tone: string, raise = 0.02) {
    const cx = center[0], cz = center[2];
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const p0: Point = [cx + Math.cos(a0) * innerRadius, roadElevation(cx + Math.cos(a0) * innerRadius, cz + Math.sin(a0) * innerRadius) + raise, cz + Math.sin(a0) * innerRadius];
      const p1: Point = [cx + Math.cos(a1) * innerRadius, roadElevation(cx + Math.cos(a1) * innerRadius, cz + Math.sin(a1) * innerRadius) + raise, cz + Math.sin(a1) * innerRadius];
      const p2: Point = [cx + Math.cos(a1) * outerRadius, roadElevation(cx + Math.cos(a1) * outerRadius, cz + Math.sin(a1) * outerRadius) + raise, cz + Math.sin(a1) * outerRadius];
      const p3: Point = [cx + Math.cos(a0) * outerRadius, roadElevation(cx + Math.cos(a0) * outerRadius, cz + Math.sin(a0) * outerRadius) + raise, cz + Math.sin(a0) * outerRadius];
      this.quad(p0, p1, p2, p3, tone);
    }
  }
}
export type CityMeshes={
  asphalt:BufferGeometry; shoulders:BufferGeometry; sidewalks:BufferGeometry;
  curbs:BufferGeometry; markings:BufferGeometry; ground:BufferGeometry;
  gravel:BufferGeometry; gutters:BufferGeometry; iron:BufferGeometry;
};
function terrainMesh(graph:DistrictRoadGraph):BufferGeometry {
  const batch=new Batch();
  const half=260,step=4,steps=Math.round(half*2/step);
  // Shared sample corners generate identical colors across every neighboring
  // triangle. No random per-cell color selection and therefore no checkerboard.
  const heights=new Float32Array((steps+1)*(steps+1));
  const colors=new Array<Color>((steps+1)*(steps+1));
  const index=(i:number,j:number)=>j*(steps+1)+i;
  for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
    const x=-half+i*step,z=-half+j*step,k=index(i,j);
    heights[k]=districtTerrainHeight(x,z);
    colors[k]=terrainColor(x,z,graph);
  }
  for(let j=0;j<steps;j++)for(let i=0;i<steps;i++){
    const v=(ix:number,iz:number):Point=>[-half+ix*step,heights[index(ix,iz)],-half+iz*step];
    batch.quadColors(v(i,j),v(i+1,j),v(i+1,j+1),v(i,j+1),
      [colors[index(i,j)],colors[index(i+1,j)],
        colors[index(i+1,j+1)],colors[index(i,j+1)]]);
  }
  return batch.geometry();
}
/**
 * The road graph is navigation authority, but the render-only asphalt union
 * must have a unique owner at every junction. Form a small, non-circular,
 * convex envelope from the actual incident approach widths.
 */
export function junctionAsphaltRegions(graph:DistrictRoadGraph): FootprintRegion[] {
  return graph.nodes.map(node=>{
    const [x,,z]=node.position;
    const footprint: [number,number][]=[[x,z]];
    for(const edge of graph.edges){
      if(edge.from!==node.id&&edge.to!==node.id)continue;
      const forward=edge.from===node.id;
      const pts=forward?edge.centerline:[...edge.centerline].reverse();
      const len=edge.centerline.slice(1).reduce((n,p,i)=>
        n+Math.hypot(p[0]-edge.centerline[i][0],p[2]-edge.centerline[i][2]),0);
      const dx=pts[2][0]-pts[0][0],dz=pts[2][2]-pts[0][2];
      const d=Math.hypot(dx,dz)||1,ux=dx/d,uz=dz/d;
      const reach=Math.min(4.8,len*.28);
      const half=edge.widthM*.5;
      footprint.push([x+ux*reach+uz*half,z+uz*reach-ux*half],
        [x+ux*reach-uz*half,z+uz*reach+ux*half]);
    }
    return region(convexHull(footprint));
  });
}
function ribbonQuads(points:readonly XYZ[],left:number,right:number,raise:number){
  if(points.length<2)return [] as ClippedVertex[][];
  const quads:ClippedVertex[][]=[];
  for(let i=0;i<points.length-1;i++){
    const a=points[i],b=points[i+1],dx=b[0]-a[0],dz=b[2]-a[2];
    const len=Math.hypot(dx,dz);
    if(len<1e-8)continue;
    const nx=-dz/len,nz=dx/len;
    quads.push([
      [a[0]+nx*left,a[1]+raise,a[2]+nz*left],
      [b[0]+nx*left,b[1]+raise,b[2]+nz*left],
      [b[0]+nx*right,b[1]+raise,b[2]+nz*right],
      [a[0]+nx*right,a[1]+raise,a[2]+nz*right],
    ]);
  }
  return quads;
}
function ribbonJoin(points:readonly XYZ[],i:number,halfWidth:number,
  raise:number):ClippedVertex[] {
  const a=points[i-1],b=points[i],c=points[i+1];
  const direction=(p:XYZ,q:XYZ):[number,number]=>{
    const dx=q[0]-p[0],dz=q[2]-p[2],d=Math.hypot(dx,dz)||1;
    return [-dz/d,dx/d];
  };
  const v=direction(a,b),w=direction(b,c);
  const hull=convexHull([
    [b[0],b[2]],
    [b[0]+v[0]*halfWidth,b[2]+v[1]*halfWidth],
    [b[0]-v[0]*halfWidth,b[2]-v[1]*halfWidth],
    [b[0]+w[0]*halfWidth,b[2]+w[1]*halfWidth],
    [b[0]-w[0]*halfWidth,b[2]-w[1]*halfWidth],
  ]);
  return hull.map(([x,z])=>[x,b[1]+raise,z] as ClippedVertex);
}
function crossingMarkings(path:readonly XYZ[],stripe:(poly:ClippedVertex[])=>void){
  if(path.length<2)return;
  const a=path[0],b=path[path.length-1],dx=b[0]-a[0],dz=b[2]-a[2];
  const len=Math.hypot(dx,dz);
  if(len<2)return;
  const dir:[number,number]=[dx/len,dz/len];
  const nx=-dir[1],nz=dir[0];
  const stripes=Math.max(3,Math.floor((len-1.5)/.95));
  for(let i=0;i<stripes;i++){
    const t=(i+.5)/stripes,x=a[0]+dx*t,z=a[2]+dz*t;
    const v=(s:number,r:number):ClippedVertex=>[
      x+dir[0]*s+nx*r,roadElevation(x,z)+.038,z+dir[1]*s+nz*r];
    stripe([v(-.24,-.825),v(.24,-.825),v(.24,.825),v(-.24,.825)]);
  }
}
export type CornerFillet = {
  nodeId: string;
  arc: [number, number][];
  inwardGutterArc: [number, number][];
  outwardCapArc: [number, number][];
  curbFaceQuads: ClippedVertex[][];
  curbCapQuads: ClippedVertex[][];
  gutterQuads: ClippedVertex[][];
  asphaltWedge: ClippedVertex[];
  wedgeRegion: FootprintRegion;
};
export function buildJunctionCornerFillets(graph:DistrictRoadGraph): CornerFillet[] {
  const fillets: CornerFillet[] = [];
  for (const node of graph.nodes) {
    const incident: Array<{
      edge: (typeof graph.edges)[number];
      ux: number; uz: number; theta: number; w: number; len: number;
    }> = [];
    for (const edge of graph.edges) {
      if (edge.from !== node.id && edge.to !== node.id) continue;
      const forward = edge.from === node.id;
      const pts = forward ? edge.centerline : [...edge.centerline].reverse();
      const len = edge.centerline.slice(1).reduce((sum, p, i) =>
        sum + Math.hypot(p[0] - edge.centerline[i][0], p[2] - edge.centerline[i][2]), 0);
      const dx = pts[1][0] - pts[0][0], dz = pts[1][2] - pts[0][2];
      const d = Math.hypot(dx, dz) || 1;
      const ux = dx / d, uz = dz / d;
      const theta = Math.atan2(uz, ux);
      incident.push({ edge, ux, uz, theta, w: edge.widthM * 0.5, len });
    }
    if (incident.length < 2) continue;
    incident.sort((a, b) => a.theta - b.theta);
    const n = incident.length;
    for (let i = 0; i < n; i++) {
      const a = incident[i], b = incident[(i + 1) % n];
      const deltaTheta = ((b.theta - a.theta) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (deltaTheta < 0.25 || deltaTheta > 2.92) continue;

      const nAx = -a.uz, nAz = a.ux;
      const nBx = b.uz, nBz = -b.ux;
      const curbOffsetA = a.w + 0.22;
      const curbOffsetB = b.w + 0.22;
      const pAx = node.position[0] + nAx * curbOffsetA;
      const pAz = node.position[2] + nAz * curbOffsetA;
      const pBx = node.position[0] + nBx * curbOffsetB;
      const pBz = node.position[2] + nBz * curbOffsetB;

      const det = a.ux * b.uz - a.uz * b.ux;
      if (Math.abs(det) < 0.05) continue;
      const dx = pBx - pAx, dz = pBz - pAz;
      const tA = (dx * b.uz - dz * b.ux) / det;
      const cCorner: [number, number] = [pAx + tA * a.ux, pAz + tA * a.uz];

      const R_target = Math.min(4.2, Math.max(2.2, (a.w + b.w) * 0.42));
      const tanHalf = Math.tan((Math.PI - deltaTheta) / 2);
      let dTan = R_target * tanHalf;
      const maxReach = Math.min(4.8, a.len * 0.35, b.len * 0.35);
      if (dTan > maxReach) {
        dTan = maxReach;
      }
      const R_eff = dTan / (tanHalf || 1);

      const tAx = cCorner[0] + a.ux * dTan;
      const tAz = cCorner[1] + a.uz * dTan;
      const tBx = cCorner[0] + b.ux * dTan;
      const tBz = cCorner[1] + b.uz * dTan;

      const bisX = a.ux + b.ux, bisZ = a.uz + b.uz;
      const bisLen = Math.hypot(bisX, bisZ) || 1;
      const uBisX = bisX / bisLen, uBisZ = bisZ / bisLen;
      const distToCenter = R_eff / (Math.sin(deltaTheta / 2) || 1);
      const oX = cCorner[0] + uBisX * distToCenter;
      const oZ = cCorner[1] + uBisZ * distToCenter;

      const alphaA = Math.atan2(tAz - oZ, tAx - oX);
      const alphaB = Math.atan2(tBz - oZ, tBx - oX);
      let sweep = alphaB - alphaA;
      while (sweep < -Math.PI) sweep += Math.PI * 2;
      while (sweep > Math.PI) sweep -= Math.PI * 2;

      const M = 6;
      const arc: [number, number][] = [];
      const inwardGutterArc: [number, number][] = [];
      const outwardCapArc: [number, number][] = [];

      for (let s = 0; s <= M; s++) {
        const frac = s / M;
        const angle = alphaA + sweep * frac;
        const cosA = Math.cos(angle), sinA = Math.sin(angle);
        const px = oX + cosA * R_eff, pz = oZ + sinA * R_eff;
        arc.push([px, pz]);
        inwardGutterArc.push([oX + cosA * Math.max(0.2, R_eff - 0.22), oZ + sinA * Math.max(0.2, R_eff - 0.22)]);
        outwardCapArc.push([oX + cosA * (R_eff + 0.15), oZ + sinA * (R_eff + 0.15)]);
      }

      const curbFaceQuads: ClippedVertex[][] = [];
      const curbCapQuads: ClippedVertex[][] = [];
      const gutterQuads: ClippedVertex[][] = [];

      for (let s = 0; s < M; s++) {
        const p0 = arc[s], p1 = arc[s + 1];
        const g0 = inwardGutterArc[s], g1 = inwardGutterArc[s + 1];
        const c0 = outwardCapArc[s], c1 = outwardCapArc[s + 1];

        const yGutter0 = roadElevation(p0[0], p0[1]) + 0.007;
        const yGutter1 = roadElevation(p1[0], p1[1]) + 0.007;
        const yCurb0 = roadElevation(p0[0], p0[1]) + 0.127;
        const yCurb1 = roadElevation(p1[0], p1[1]) + 0.127;

        curbFaceQuads.push([
          [p0[0], yGutter0, p0[1]],
          [p0[0], yCurb0, p0[1]],
          [p1[0], yCurb1, p1[1]],
          [p1[0], yGutter1, p1[1]],
        ]);
        curbCapQuads.push([
          [p0[0], yCurb0, p0[1]],
          [c0[0], yCurb0, c0[1]],
          [c1[0], yCurb1, c1[1]],
          [p1[0], yCurb1, p1[1]],
        ]);
        gutterQuads.push([
          [g0[0], yGutter0, g0[1]],
          [p0[0], yGutter0, p0[1]],
          [p1[0], yGutter1, p1[1]],
          [g1[0], yGutter1, g1[1]],
        ]);
      }

      const asphaltWedge: ClippedVertex[] = [
        [cCorner[0], roadElevation(cCorner[0], cCorner[1]) + 0.018, cCorner[1]],
        [tAx, roadElevation(tAx, tAz) + 0.018, tAz],
        ...arc.map(([x, z]) => [x, roadElevation(x, z) + 0.018, z] as ClippedVertex),
        [tBx, roadElevation(tBx, tBz) + 0.018, tBz],
      ];
      const wedgeRegion = region(convexHull([
        cCorner, [tAx, tAz], ...arc, [tBx, tBz],
      ]));

      fillets.push({
        nodeId: node.id,
        arc,
        inwardGutterArc,
        outwardCapArc,
        curbFaceQuads,
        curbCapQuads,
        gutterQuads,
        asphaltWedge,
        wedgeRegion,
      });
    }
  }
  return fillets;
}
export function buildCityMeshes(graph:DistrictRoadGraph):CityMeshes {
  const ground=terrainMesh(graph);
  const prop=buildProposedIndustrialRoads(graph);
  return {
    ground,
    asphalt: prop.asphalt,
    gutters: prop.gutters,
    curbs: prop.curbs,
    sidewalks: prop.sidewalks,
    shoulders: prop.verges,
    gravel: prop.verges,
    markings: prop.markings,
    iron: prop.iron,
  };
}

export function parcelShape(parcel:Parcel):Shape {
  const w=parcel.widthM/2,d=parcel.depthM/2;
  const pts:readonly (readonly [number,number])[]=parcel.shape==="L"?
    [[-w,-d],[w,-d],[w,d],[-w*.28,d],[-w*.28,d*.06],[-w,d*.06]]:
    parcel.shape==="T"?
    [[-w*.42,-d],[w*.42,-d],[w*.42,-d*.20],[w,-d*.20],
      [w,d],[-w,d],[-w,-d*.20],[-w*.42,-d*.20]]:
    [[-w,-d],[w,-d],[w,d],[-w,d]];
  const shape=new Shape();
  pts.forEach(([x,z],i)=>{
    if(i===0)shape.moveTo(x,-z);else shape.lineTo(x,-z);
  });
  shape.closePath();return shape;
}
export function buildingGeometry(parcel:Parcel):ExtrudeGeometry {
  const shape=parcelShape(parcel);
  const geom=new ExtrudeGeometry(shape,{depth:parcel.heightM,bevelEnabled:false,steps:1,
    curveSegments:2});
  geom.rotateX(-Math.PI/2);
  geom.computeVertexNormals();
  return geom;
}
