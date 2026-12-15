/**
 * Deterministic spatial contract for small props and open service yards.
 * Decoration has NO physics bodies, but must not occupy driveable or
 * pedestrian route clearance, hero bounds, or existing architectural plots.
 */
import { M3_ROAD_GRAPH, type DistrictRoadGraph, type XZ, type XYZ,
  tangentAt, roadElevation } from "./roadGraph";
import { M3_PARCELS, HERO_CLEARANCE, parcelOverlapsRoad,
  parcelOverlapsParcel, type Parcel } from "./parcels";

export type CityBox = {
  position:[number,number,number];
  scale:[number,number,number];
  yaw?:number; color:string;
};
export type CityYard = {
  id:string;parcelId:string;center:XYZ; yaw:number;
  widthM:number;depthM:number;plot:XZ[];
};
export type CityStreetFixture = {
  id:string;kind:"lamp"|"bollard"|"utility"|"shrub"|"hydrant"|"sign"|"utilityPole"|"barrier";
  x:number;z:number;y:number;radiusM:number;roadId:string;yaw?:number;variant?:string;
};
const pointDist=(x:number,z:number,a:XYZ,b:XYZ)=>{
  const dx=b[0]-a[0],dz=b[2]-a[2];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz);
};
export function inHeroClearance(x:number,z:number,pad=0){
  return x>=HERO_CLEARANCE.minX-pad&&x<=HERO_CLEARANCE.maxX+pad&&
    z>=HERO_CLEARANCE.minZ-pad&&z<=HERO_CLEARANCE.maxZ+pad;
}
export function distanceToParcel(x:number,z:number,parcel:Parcel):number {
  const poly=parcel.plot;
  let within=false,best=Infinity;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[j],b=poly[i];
    const dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
    best=Math.min(best,Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t));
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])
      within=!within;
  }
  return within?0:best;
}
export function clearStreetPoint(x:number,z:number,radiusM:number,
  parcels:readonly Parcel[]=M3_PARCELS,graph:DistrictRoadGraph=M3_ROAD_GRAPH,
  options?: { allowSidewalk?: boolean; allowRoadEdge?: boolean }):boolean{
  if(inHeroClearance(x,z,radiusM+1.6))return false;
  if(parcels.some(p=>distanceToParcel(x,z,p)<radiusM+.45))return false;
  if(!options?.allowRoadEdge && graph.edges.some(edge=>pointDist(x,z,edge.centerline[0],
    edge.centerline[edge.centerline.length-1]) <
      edge.widthM*.5+edge.shoulderM+radiusM+.25))return false;
  if(!options?.allowSidewalk && graph.sidewalkPaths.some(link=>link.centerline.some((pt,i)=>{
    if(i===0)return false;
    return pointDist(x,z,link.centerline[i-1],pt) <
      link.widthM*.5+radiusM+.18;
  })))return false;
  return true;
}
function yardRect(p:Parcel,width:number,depth:number,backDistance:number):{
  center:XYZ;plot:XZ[];
} {
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  const center:XYZ=[p.center[0]+s*backDistance,.054,
    p.center[2]+c*backDistance];
  const poly:XZ[]=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>
    [center[0]+a*width*.5*c+b*depth*.5*s,
      center[2]-a*width*.5*s+b*depth*.5*c]);
  return {center,plot:poly};
}
export function createServiceYards(
  parcels:readonly Parcel[]=M3_PARCELS,graph:DistrictRoadGraph=M3_ROAD_GRAPH):CityYard[]{
  const yards:CityYard[]=[];
  for(let i=0;i<parcels.length;i++){
    const p=parcels[i];
    if(i%3===2||p.kind==="silo")continue;
    const width=Math.min(p.widthM*.84,8),depth=3.2;
    const candidate=yardRect(p,width,depth,p.depthM*.5+depth*.5+.58);
    const yard={id:`yard:${p.id}`,parcelId:p.id,center:candidate.center,
      yaw:p.yaw,widthM:width,depthM:depth,plot:candidate.plot};
    if(candidate.plot.some(([x,z])=>inHeroClearance(x,z,1.1)||
      Math.abs(x)>69||Math.abs(z)>54))continue;
    if(parcelOverlapsRoad({plot:candidate.plot},graph,1.0))continue;
    if(parcels.some(other=>parcelOverlapsParcel({plot:candidate.plot} as Parcel,
      other,.35)))continue;
    if(yards.some(other=>parcelOverlapsParcel(
      {plot:candidate.plot} as Parcel,{plot:other.plot} as Parcel,.45)))continue;
    yards.push(yard);
  }
  return yards;
}
export function createStreetFixtures(
  graph:DistrictRoadGraph=M3_ROAD_GRAPH,parcels:readonly Parcel[]=M3_PARCELS):
  CityStreetFixture[]{
  const fixtures:CityStreetFixture[]=[];
  for(const edge of graph.edges){
    if(edge.roadClass==="alley")continue;
    const path=edge.centerline;
    const samples=path.length;
    for(let k=5;k<samples-5;k+=Math.max(7,Math.round(12/2))){
      const tangent=tangentAt(path,k);
      const normal:[number,number]=[-tangent[1],tangent[0]];
      const side=((k+edge.id.length)%2===0)?1:-1;
      const off=edge.widthM*.5+3.05;
      const x=path[k][0]+normal[0]*side*off;
      const z=path[k][2]+normal[1]*side*off;
      const radiusM=.25;
      if(!clearStreetPoint(x,z,radiusM,parcels,graph))continue;
      fixtures.push({id:`lamp:${edge.id}:${k}`,kind:"lamp",
        x,z,y:roadElevation(x,z),radiusM,roadId:edge.id});
    }
    // Fire hydrants placed along collector and local road sidewalk verges
    if(edge.roadClass==="collector"||edge.roadClass==="local"){
      const hydrantK=Math.floor(samples*0.42);
      if(hydrantK>2&&hydrantK<samples-2){
        const tangent=tangentAt(path,hydrantK);
        const normal:[number,number]=[-tangent[1],tangent[0]];
        for(const side of [1, -1]){
          const off=edge.widthM*.5+3.05;
          const x=path[hydrantK][0]+normal[0]*side*off;
          const z=path[hydrantK][2]+normal[1]*side*off;
          if(clearStreetPoint(x,z,.35,parcels,graph)){
            fixtures.push({id:`hydrant:${edge.id}:${hydrantK}:${side}`,kind:"hydrant",
              x,z,y:roadElevation(x,z),radiusM:.35,roadId:edge.id,
              yaw:-Math.atan2(tangent[1],tangent[0])});
            break;
          }
        }
      }
    }
    // Street regulatory / warning signs near intersection approaches
    if(edge.roadClass==="collector"||edge.roadClass==="local"){
      for(const k of [3, samples-4]){
        if(k<=1||k>=samples-1)continue;
        const tangent=tangentAt(path,k);
        const normal:[number,number]=[-tangent[1],tangent[0]];
        const side=k===3?1:-1;
        const off=edge.widthM*.5+3.05;
        const x=path[k][0]+normal[0]*side*off;
        const z=path[k][2]+normal[1]*side*off;
        if(clearStreetPoint(x,z,.25,parcels,graph)){
          fixtures.push({id:`sign:${edge.id}:${k}`,kind:"sign",
            x,z,y:roadElevation(x,z),radiusM:.25,roadId:edge.id,
            yaw:-Math.atan2(tangent[1],tangent[0]),
            variant:edge.roadClass==="collector"?"yield":"speed"});
        }
      }
    }
    // Heavy timber utility poles with transformers on outer verges
    if(edge.roadClass==="local"||edge.roadClass==="service"){
      const poleK=Math.floor(samples*0.68);
      if(poleK>4&&poleK<samples-4){
        const tangent=tangentAt(path,poleK);
        const normal:[number,number]=[-tangent[1],tangent[0]];
        const side=((edge.id.length+poleK)%2===0)?-1:1;
        const off=edge.widthM*.5+3.2;
        const x=path[poleK][0]+normal[0]*side*off;
        const z=path[poleK][2]+normal[1]*side*off;
        if(clearStreetPoint(x,z,.45,parcels,graph)){
          fixtures.push({id:`utilityPole:${edge.id}:${poleK}`,kind:"utilityPole",
            x,z,y:roadElevation(x,z),radiusM:.45,roadId:edge.id,
            yaw:-Math.atan2(tangent[1],tangent[0])});
        }
      }
    }
    // Safety corner bollards at approach mouths protecting pedestrian curb corners
    if(edge.roadClass==="collector"||edge.roadClass==="local"){
      for(const k of [2, samples-3]){
        if(k<=0||k>=samples-1)continue;
        const tangent=tangentAt(path,k);
        const normal:[number,number]=[-tangent[1],tangent[0]];
        for(const side of [-1, 1]){
          const off=edge.widthM*.5+0.32;
          const x=path[k][0]+normal[0]*side*off;
          const z=path[k][2]+normal[1]*side*off;
          if(clearStreetPoint(x,z,.20,parcels,graph,{allowSidewalk:true,allowRoadEdge:true})){
            fixtures.push({id:`bollard:${edge.id}:${k}:${side}`,kind:"bollard",
              x,z,y:roadElevation(x,z),radiusM:.20,roadId:edge.id});
          }
        }
      }
    }
    // Corrugated guardrail barriers along canal bends
    if(edge.id.includes("canal")||edge.id.includes("bend")){
      for(let k=2;k<samples-2;k+=3){
        const tangent=tangentAt(path,k);
        const normal:[number,number]=[-tangent[1],tangent[0]];
        const side=1;
        const off=edge.widthM*.5+0.42;
        const x=path[k][0]+normal[0]*side*off;
        const z=path[k][2]+normal[1]*side*off;
        if(clearStreetPoint(x,z,.35,parcels,graph,{allowRoadEdge:true,allowSidewalk:true})){
          fixtures.push({id:`barrier:${edge.id}:${k}`,kind:"barrier",
            x,z,y:roadElevation(x,z),radiusM:.35,roadId:edge.id,
            yaw:-Math.atan2(tangent[1],tangent[0])});
        }
      }
    }
    // Shrubs use separate clear verge patches, never the sidewalk strip.
    if(edge.roadClass!=="service"){
      for(let k=7;k<samples-7;k+=9){
        const tangent=tangentAt(path,k);
        const normal:[number,number]=[-tangent[1],tangent[0]];
        const off=edge.widthM*.5+3.5;
        const side=edge.id.length%2===0?1:-1;
        const x=path[k][0]+normal[0]*side*off;
        const z=path[k][2]+normal[1]*side*off;
        if(clearStreetPoint(x,z,.42,parcels,graph))
          fixtures.push({id:`shrub:${edge.id}:${k}`,kind:"shrub",
            x,z,y:roadElevation(x,z),radiusM:.42,roadId:edge.id});
      }
    }
  }
  return fixtures;
}
export const M31_CITY_YARDS=createServiceYards();
export const M31_STREET_FIXTURES=createStreetFixtures();
