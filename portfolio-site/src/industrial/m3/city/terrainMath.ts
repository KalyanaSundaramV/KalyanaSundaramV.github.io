/**
 * Zero-dependency terrain sampler for the M3.1-C district. All samples depend
 * on world position, not quad identity. Elevated berms start OUTSIDE all lanes.
 */
import type { DistrictRoadGraph, XYZ } from "./roadGraph";
const saturate=(n:number)=>Math.max(0,Math.min(1,n));
const smooth=(a:number,b:number,x:number)=>{
  const t=saturate((x-a)/(b-a));return t*t*(3-2*t);
};
function hash(ix:number,iz:number){
  let n=Math.imul(ix,374761393)^Math.imul(iz,668265263);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967295;
}
/** Continuous gradient noise: never keyed to individual terrain quads. */
export function noise(x:number,z:number){
  const ix=Math.floor(x),iz=Math.floor(z);
  const tx=smooth(0,1,x-ix),tz=smooth(0,1,z-iz);
  const a=hash(ix,iz)*(1-tx)+hash(ix+1,iz)*tx;
  const b=hash(ix,iz+1)*(1-tx)+hash(ix+1,iz+1)*tx;
  return a*(1-tz)+b*tz;
}
function terrainNoise(x:number,z:number){
  const warpX=(noise(x*.018+23,z*.018+7)-.5)*13;
  const warpZ=(noise(x*.018+8,z*.018+29)-.5)*13;
  return .55*noise((x+warpX)*.041,(z+warpZ)*.041)+
    .29*noise((x-warpZ)*.10,(z+warpX)*.10)+
    .16*noise(x*.24,z*.24);
}
function segmentDistance(x:number,z:number,a:XYZ,b:XYZ){
  const dx=b[0]-a[0],dz=b[2]-a[2],d=dx*dx+dz*dz||1;
  const t=saturate(((x-a[0])*dx+(z-a[2])*dz)/d);
  return Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz);
}
/** Only the distant decorative berm rises; agent & vehicle paths stay flat. */
export function districtTerrainHeight(x:number,z:number):number {
  const out=smooth(72,155,Math.max(Math.abs(x),Math.abs(z)));
  const hills=(.95+2.1*terrainNoise(x*.7,z*.7))*out;
  return .046+.012*(terrainNoise(x,z)-.5)+hills;
}

export function terrainMaterialMix(x:number,z:number,graph:DistrictRoadGraph){
  const variation=terrainNoise(x,z);
  const soilNoise=noise(x*.015+41,z*.015-4);
  let gap=Infinity;
  if(Math.abs(x)<95&&Math.abs(z)<85){
    for(const edge of graph.edges){
      const line=edge.centerline;
      gap=Math.min(gap,segmentDistance(x,z,line[0],line[line.length-1])-edge.widthM*.5);
    }
  }
  const dust=1-smooth(2.1,13,gap);
  const bare=smooth(.36,.65,soilNoise)*.4+dust*.67;
  return {variation,soilWeight:saturate(bare),gapM:gap};
}
