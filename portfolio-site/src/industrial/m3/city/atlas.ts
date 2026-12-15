/**
 * Tiny, generated 2x2 material atlas: dirt/grass, gravel, asphalt, concrete.
 * No downloaded textures, licensing requirements, or runtime I/O.
 */
import { DataTexture, RGBAFormat, NearestFilter, SRGBColorSpace } from "three";

export function createDistrictMaterialAtlas(): DataTexture {
  const size=128, tileSize=size/2;
  const data=new Uint8Array(size*size*4);
  const bases:[[number,number,number],[number,number,number],
    [number,number,number],[number,number,number]]=[
    [194,191,163],[204,200,187],[193,195,190],[216,214,205],
  ];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const tile=Math.floor(x/tileSize)+2*Math.floor(y/tileSize);
    const [r,g,b]=bases[tile];
    const noise=((Math.imul(x+19,73856093)^Math.imul(y+37,19349663))>>>0)%31-15;
    const grain=(tile===1?1.7:tile===2?1.15:.74)*noise;
    const i=(y*size+x)*4;
    data[i]=Math.max(0,Math.min(255,r+grain));
    data[i+1]=Math.max(0,Math.min(255,g+grain));
    data[i+2]=Math.max(0,Math.min(255,b+grain));
    data[i+3]=255;
  }
  const atlas=new DataTexture(data,size,size,RGBAFormat);
  atlas.magFilter=NearestFilter;
  atlas.minFilter=NearestFilter;
  atlas.colorSpace=SRGBColorSpace;
  atlas.needsUpdate=true;
  return atlas;
}
export const M3_DISTRICT_ATLAS=createDistrictMaterialAtlas();
