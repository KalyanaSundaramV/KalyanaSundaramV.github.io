import { useMemo } from 'react';
import { Euler, Vector3 } from 'three';
import type { BuildingPartSpec, Vec3 } from '@/lib/destruction';
import { RURAL, type RuralQuality } from './config';
import { ruralHeroAccents } from './geometry';
import { RuralInstances, type RuralInstance } from './RuralInstances';

/** Ornament transforms are derived from live owner IDs; one opaque instance batch.
 * Any damage revision or detachment removes that owner's trim in the same render. */
export function RuralHeroAccents({parts,fractures,revisions,quality='medium'}:{
  parts:readonly BuildingPartSpec[];fractures:Readonly<Record<string,unknown>>;
  revisions:Readonly<Record<string,number>>;quality?:RuralQuality;
}){
  const instances=useMemo(()=>{
    const source=new Map(parts.map(p=>[p.id,p]));
    const output:RuralInstance[]=[];
    const v=new Vector3(),e=new Euler();
    for(const accent of ruralHeroAccents(parts,fractures,revisions,quality)){
      const part=source.get(accent.anchorId);if(!part)continue;
      e.set(...part.rotation);v.set(...accent.localPosition).applyEuler(e);
      const position:Vec3=[v.x+part.position[0],v.y+part.position[1],v.z+part.position[2]];
      output.push({position,scale:accent.scale,rotation:part.rotation,color:accent.color??(accent.material==='roof'?RURAL.palette.roof:accent.material==='stone'?RURAL.palette.stone:RURAL.palette.beam)});
    }
    return output;
  },[parts,fractures,revisions,quality]);
  return <group name="Rural-v14-Owner-Accents"><RuralInstances items={instances}/></group>;
}
