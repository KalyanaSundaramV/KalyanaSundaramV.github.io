/**
 * M3-D deterministic, road-aligned building parcels, conservative SAT footprints.
 * The parcel envelopes include the entire L/T-shaped geometry; roads are
 * checked against every sampled road segment, including curvature and alleys.
 */
import {
  M3_ROAD_GRAPH, offsetLine, tangentAt, type DistrictRoadGraph, type RoadEdge,
  type XYZ, type XZ,
} from "./roadGraph";

export type BuildingUse = "warehouse" | "workshop" | "shop" | "shed" | "silo" | "depot";
export type Parcel = {
  id: string; roadId: string; kind: BuildingUse; center: XYZ;
  yaw: number; widthM: number; depthM: number; heightM: number;
  roof: "gable"|"sawtooth"|"flat"|"barrel";
  shape:"rect"|"L"|"T"; color: string; plot: XZ[];
  frontage: XZ[]; doorSide: 1 | -1;
};
export const HERO_CLEARANCE = {minX:-11.5,maxX:17.5,minZ:-11.1,maxZ:11.2};
export const DISTRICT_EXTENT = {minX:-70,maxX:70,minZ:-55,maxZ:55};
function randGenerator(seed:number) {
  let state=(seed>>>0)||1;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}
const colors=["#ae7d66","#c4b29b","#889995","#aa927a","#ae6555",
  "#b5a58e","#8d8c7d","#c9b8a0","#87918f","#bfa188"];
const length=(a:XZ,b:XZ)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const sub=(a:XZ,b:XZ):XZ=>[a[0]-b[0],a[1]-b[1]];
const dot=(a:XZ,b:XZ)=>a[0]*b[0]+a[1]*b[1];
const signed=(a:XZ,b:XZ,c:XZ)=>
 (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function rect(center:XZ,dir:XZ,width:number,depth:number):XZ[]{
  const normal:XZ=[-dir[1],dir[0]];
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([s,t])=>
    [center[0]+dir[0]*width*.5*s+normal[0]*depth*.5*t,
     center[1]+dir[1]*width*.5*s+normal[1]*depth*.5*t] as XZ);
}
function boundsOverlap(a:XZ[],b:XZ[],margin=0):boolean {
  for(const poly of [a,b]){
    for(let i=0;i<poly.length;i++){
      const q=poly[i],r=poly[(i+1)%poly.length];
      const axis:XZ=[-(r[1]-q[1]),r[0]-q[0]];
      const ap=a.map(p=>dot(p,axis)),bp=b.map(p=>dot(p,axis));
      const range=margin*Math.hypot(axis[0],axis[1]);
      if(Math.max(...ap)+range<Math.min(...bp)||
         Math.max(...bp)+range<Math.min(...ap))return false;
    }
  }
  return true;
}
function pointSegmentDistance(p:XZ,a:XZ,b:XZ):number {
  const dx=b[0]-a[0],dz=b[1]-a[1],d2=dx*dx+dz*dz||1;
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/d2));
  return length(p,[a[0]+dx*t,a[1]+dz*t]);
}
function segmentsIntersect(a:XZ,b:XZ,c:XZ,d:XZ):boolean {
  const ab1=signed(a,b,c),ab2=signed(a,b,d),cd1=signed(c,d,a),cd2=signed(c,d,b);
  return ab1*ab2<=0&&cd1*cd2<=0;
}
function polygonSegmentDistance(polygon:XZ[],a:XZ,b:XZ):number{
  let best=Infinity;
  for(let i=0;i<polygon.length;i++){
    const c=polygon[i],d=polygon[(i+1)%polygon.length];
    if(segmentsIntersect(a,b,c,d))return 0;
    best=Math.min(best,pointSegmentDistance(c,a,b),pointSegmentDistance(d,a,b),
      pointSegmentDistance(a,c,d),pointSegmentDistance(b,c,d));
  }
  // Segment fully inside polygon also counts as overlap.
  if(isInside(a,polygon)||isInside(b,polygon))return 0;
  return best;
}
function isInside(p:XZ,polygon:XZ[]):boolean {
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];
    if(((a[1]>p[1])!==(b[1]>p[1]))&&
      p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
function hitsHero(points:XZ[]):boolean {
  return boundsOverlap(points,[
    [HERO_CLEARANCE.minX,HERO_CLEARANCE.minZ],
    [HERO_CLEARANCE.maxX,HERO_CLEARANCE.minZ],
    [HERO_CLEARANCE.maxX,HERO_CLEARANCE.maxZ],
    [HERO_CLEARANCE.minX,HERO_CLEARANCE.maxZ],
  ]);
}
export function parcelOverlapsRoad(parcel:Pick<Parcel,"plot">,
  graph:DistrictRoadGraph=M3_ROAD_GRAPH, extra=0):string|null{
  for(const edge of graph.edges) {
    const samples=edge.centerline;
    const limit=edge.widthM/2+edge.shoulderM+extra;
    for(let i=1;i<samples.length;i++){
      const a:XZ=[samples[i-1][0],samples[i-1][2]],
        b:XZ=[samples[i][0],samples[i][2]];
      if(polygonSegmentDistance(parcel.plot,a,b)<limit-.0001)return edge.id;
    }
    // Junctions have their own asphalt joining fillets.
  }
  for(const node of graph.nodes){
    if(Math.min(...parcel.plot.map(p=>Math.hypot(
      p[0]-node.position[0],p[1]-node.position[2])))<node.junctionRadius+1.4)
      return `junction:${node.id}`;
  }
  return null;
}
export function parcelOverlapsParcel(a:Parcel,b:Parcel,margin=.3):boolean{
  return boundsOverlap(a.plot,b.plot,margin);
}
export function parcelInsideExtent(parcel:Parcel):boolean{
  return parcel.plot.every(([x,z])=>
    x>DISTRICT_EXTENT.minX&&x<DISTRICT_EXTENT.maxX&&
    z>DISTRICT_EXTENT.minZ&&z<DISTRICT_EXTENT.maxZ);
}
export function createParcels(graph:DistrictRoadGraph=M3_ROAD_GRAPH,seed=24031):Parcel[]{
  const rand=randGenerator(seed);
  const occupied:Parcel[]=[];
  // Smaller outer-road setbacks versus generous warehouse yards.
  const priorities=[...graph.edges].sort((a,b)=>
    (a.roadClass==="collector"?-1:0)-(b.roadClass==="collector"?-1:0));
  for(const edge of priorities){
    const path=edge.centerline;
    const len=path.slice(1).reduce((s,p,i)=>s+Math.hypot(
      p[0]-path[i][0],p[2]-path[i][2]),0);
    // More than one chance per edge. Reject rather than pushing geometry onto roads.
    const slots = len > 26 ? 6 : len > 14 ? 4 : 3;
    for(let slot=0;slot<slots;slot++){
      for(const side of [-1,1] as const){
        if(rand()<.05)continue; // gaps, vacant yards and irregular cadence
        const f=(slot+0.5+(rand()-.5)*.26)/slots;
        const index=Math.min(path.length-2,Math.max(1,Math.round(f*(path.length-1))));
        const tangent=tangentAt(path,index);
        const normal:XZ=[-tangent[1],tangent[0]];
        const kinds:BuildingUse[]=["warehouse","workshop","shop","shed","depot","warehouse","workshop","silo","shop"];
        const kind=kinds[Math.floor(rand()*kinds.length)];
        const warehouse=kind==="warehouse"||kind==="depot";
        const width=(warehouse?9.2:kind==="shop"?5.8:6.5)*(0.8+rand()*.40);
        const depth=(warehouse?8.0:kind==="silo"?5.5:6.6)*(0.8+rand()*.38);
        const height=(warehouse?6.0:kind==="shop"?3.8:5.0)*(0.85+rand()*.60);
        const baseMargin=edge.widthM/2+edge.shoulderM+2.6+rand()*2.6;
        for(let attempt=0;attempt<8;attempt++){
        const margin=baseMargin+attempt*2.55;
        const centerXZ:XZ=[
          path[index][0]+normal[0]*side*(margin+depth/2),
          path[index][2]+normal[1]*side*(margin+depth/2),
        ];
        const dir:XZ=side>0?tangent:[-tangent[0],-tangent[1]];
        const plot=rect(centerXZ,dir,width,depth);
        const frontage=offsetLine([path[Math.max(0,index-1)],path[index],
          path[Math.min(path.length-1,index+1)]],side*(edge.widthM/2+1.15))
          .map(p=>[p[0],p[2]] as XZ);
        const id=`parcel:${edge.id}:${slot}:${side>0?"north":"south"}`;
        const parcel:Parcel={id,roadId:edge.id,kind,center:[
          centerXZ[0],path[index][1]-.077,centerXZ[1]],
          yaw:-Math.atan2(dir[1],dir[0]) || 0,widthM:width,depthM:depth,
          heightM:height,roof:kind==="shop"?"flat":kind==="warehouse"?
            (rand()<.55?"sawtooth":"gable"):
            rand()<.25?"barrel":rand()<.5?"flat":"gable",
          shape:rand()<.22?"L":rand()<.18?"T":"rect",
          color:colors[occupied.length%colors.length],
          plot,frontage,doorSide:side,
        };
        if(!parcelInsideExtent(parcel)||hitsHero(plot))continue;
        if(parcelOverlapsRoad(parcel,graph,3.75))continue;
        if(occupied.some(other=>parcelOverlapsParcel(parcel,other,.65)))continue;
        occupied.push(parcel);
        break;
        }
      }
    }
  }
  return occupied;
}
export const M3_PARCELS=createParcels();
