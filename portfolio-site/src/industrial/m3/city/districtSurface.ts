/**
 * Seamless deterministic micro-grain. No tile atlas, image downloads or
 * unlicensed artwork. Color variation at building scale is supplied by the
 * continuously sampled world-space vertex colors in geometry.ts.
 */
import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat,
  RepeatWrapping, SRGBColorSpace, MeshStandardMaterial, DoubleSide,
} from "three";
import { envSurfaceTexture } from "@/components/lab/industrialTextures";

export type DistrictSurface =
  | "terrain"
  | "asphalt"
  | "aggregate"
  | "concrete"
  | "curb"
  | "markings"
  | "gutter"
  | "iron";

function mix(a:number,b:number,t:number){ return a+(b-a)*t; }
function smooth(t:number){ return t*t*(3-2*t); }
function hash(ix:number,iy:number,seed:number){
  let n=Math.imul(ix,374761393)+Math.imul(iy,668265263)+Math.imul(seed,1442695041);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967295;
}
function noise(x:number,y:number,period:number,seed:number){
  const x0=Math.floor(x),y0=Math.floor(y);
  const wrap=(v:number)=>((v%period)+period)%period;
  const tx=smooth(x-x0),ty=smooth(y-y0);
  return mix(mix(hash(wrap(x0),wrap(y0),seed),hash(wrap(x0+1),wrap(y0),seed),tx),
    mix(hash(wrap(x0),wrap(y0+1),seed),hash(wrap(x0+1),wrap(y0+1),seed),tx),ty);
}
export function createSurfaceNoiseTexture(seed=1337):DataTexture {
  const size=256,data=new Uint8Array(size*size*4);
  // All frequencies are powers-of-two periodic, so repeating UVs never
  // disclose a seam. Domain variation is not tied to the terrain mesh grid.
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size;
    const large=noise(u*8,v*8,8,seed),
      mid=noise(u*32,v*32,32,seed+7),
      fine=noise(u*128,v*128,128,seed+23),
      grit=hash(x,y,seed+59);
    const t=(large-.5)*22+(mid-.5)*18+(fine-.5)*14+(grit-.5)*10;
    const val=Math.round(Math.max(172,Math.min(239,213+t)));
    const i=(y*size+x)*4;
    data[i]=val;data[i+1]=val;data[i+2]=val;data[i+3]=255;
  }
  const map=new DataTexture(data,size,size,RGBAFormat);
  map.wrapS=RepeatWrapping;map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.colorSpace=SRGBColorSpace;map.needsUpdate=true;
  return map;
}
const MICROGRAIN=createSurfaceNoiseTexture();
const colors:Record<DistrictSurface,string>={
  terrain:"#ffffff",
  asphalt:"#ffffff",
  aggregate:"#ffffff",
  concrete:"#ffffff",
  curb:"#ffffff",
  markings:"#ffffff",
  gutter:"#ffffff",
  iron:"#ffffff",
};
const roughnessBySurface:Record<DistrictSurface,number>={
  terrain:0.99,
  asphalt:0.93,
  aggregate:0.99,
  concrete:0.89,
  curb:0.85,
  markings:0.95,
  gutter:0.94,
  iron:0.58,
};
const metalnessBySurface:Record<DistrictSurface,number>={
  terrain:0,
  asphalt:0,
  aggregate:0,
  concrete:0,
  curb:0,
  markings:0,
  gutter:0,
  iron:0.52,
};
export function createDistrictSurfaceMaterials(){
  const maps:Record<DistrictSurface,ReturnType<typeof envSurfaceTexture>|DataTexture>={
    terrain:envSurfaceTexture("groundTurf")??MICROGRAIN,
    asphalt:envSurfaceTexture("asphalt")??MICROGRAIN,
    aggregate:envSurfaceTexture("gravelTrack")??MICROGRAIN,
    concrete:envSurfaceTexture("sidewalkConcrete")??MICROGRAIN,
    curb:envSurfaceTexture("curbStone")??MICROGRAIN,
    markings:envSurfaceTexture("roadPaint")??MICROGRAIN,
    gutter:envSurfaceTexture("sidewalkConcrete")??MICROGRAIN,
    iron:MICROGRAIN,
  };
  const result={} as Record<DistrictSurface,MeshStandardMaterial>;
  for(const name of Object.keys(colors) as DistrictSurface[]){
    const isMarkings=name==="markings";
    const isIron=name==="iron";
    result[name]=new MeshStandardMaterial({
      color:colors[name],
      map:maps[name],
      vertexColors:true,
      roughness:roughnessBySurface[name],
      metalness:metalnessBySurface[name],
      side:DoubleSide,
      ...(isMarkings?{
        polygonOffset:true,
        polygonOffsetFactor:-2,
        polygonOffsetUnits:-2,
      }:isIron?{
        polygonOffset:true,
        polygonOffsetFactor:-1.5,
        polygonOffsetUnits:-1.5,
      }:{}),
    });
  }
  return result;
}
