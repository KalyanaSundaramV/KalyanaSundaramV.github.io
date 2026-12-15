import {useEffect,useMemo} from 'react';
import {BoxGeometry,EdgesGeometry} from 'three';
import type {BuildingPartSpec} from '@/lib/destruction';
import type {LocalFractureSystem} from '../fracture';
import {buildSurvivingOutlineGeometry} from '../fracture/geometry';
import {canOutlineSelection} from './selection';
/**
 * Edges of the *current surviving mesh* (including real holes), never the original
 * part's unfractured box. Disposes the previous GPU geometry on revision changes.
 * The visual is rendered in the ordinary scene; no postprocessed HTML overlays.
 */
export function SurvivingSelectionOutline({system,partId,revision,failed=false,fallbackPart}:{
  system:LocalFractureSystem;partId:string|null;revision:number;
  failed?:boolean;fallbackPart?:BuildingPartSpec;
}){
  const selected=useMemo(()=>{
    if(!partId||failed)return null;
    if(system.hasPart(partId)){
      const state=system.getState(partId);
      if(!canOutlineSelection(partId,failed,true,state.survivingVolume))return null;
      const outline=buildSurvivingOutlineGeometry(state);
      return {geometry:outline,position:state.part.position,rotation:state.part.rotation};
    }
    if(!fallbackPart||fallbackPart.id!==partId)return null;
    const box=new BoxGeometry(...fallbackPart.scale);
    const outline=new EdgesGeometry(box,25);
    box.dispose();
    return {geometry:outline,position:fallbackPart.position,rotation:fallbackPart.rotation};
  },[system,partId,revision,failed,fallbackPart]);
  useEffect(()=>()=>{selected?.geometry.dispose();},[selected]);
  if(!selected)return null;
  return (
    <lineSegments position={selected.position} rotation={selected.rotation}
      geometry={selected.geometry} renderOrder={80} raycast={()=>{}}>
      <lineBasicMaterial color="#ffd17a" transparent opacity={0.9}
        depthTest={true} depthWrite={false} toneMapped={false}/>
    </lineSegments>
  );
}
