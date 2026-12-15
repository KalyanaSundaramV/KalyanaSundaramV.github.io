import type {BuildingPartSpec} from "@/lib/destruction";
import {getPartBounds,type PartBounds} from "@/lib/structuralSupport";
import type {PartContinuityAnalysis} from "../fracture/continuity";
import type {StructuralEngine} from "./engine";
import {structuralConnectionId} from "./engine";

function gap(a:PartBounds,b:PartBounds,axis:number):number{
  return Math.max(0,a.min[axis]-b.max[axis],b.min[axis]-a.max[axis]);
}
/** Conservative rejection only: possible AABB contact is NOT proof of support.
 * Covers both load-bearing edges (slabs, walls, columns, beams, roofs) and
 * non-structural attachment edges (trim, windows, doors) so disconnected trim
 * or slabs never retain fixed ownership over cut-away voids.
 * Recompute on damage revisions, never on every animation frame. */
export function lostBearingConnections(parts:readonly BuildingPartSpec[],
  engine:StructuralEngine,damaged:ReadonlySet<string>,failed:ReadonlySet<string>,
  continuity:(id:string)=>PartContinuityAnalysis|null):string[]{
  if(!damaged.size)return [];
  const byId=new Map(parts.map(p=>[p.id,p]));
  const original=new Map<string,PartBounds>();
  const surviving=new Map<string,PartBounds[]>();
  const bounds=(p:BuildingPartSpec)=>{
    let b=original.get(p.id);if(!b){b=getPartBounds(p);original.set(p.id,b);}return b;
  };
  const current=(p:BuildingPartSpec)=>{
    let b=surviving.get(p.id);if(b)return b;
    const reading=damaged.has(p.id)?continuity(p.id):null;
    b=reading?reading.clusters.map(c=>getPartBounds({...p,position:c.boundsPosition,scale:c.boundsScale})):
      [bounds(p)];
    surviving.set(p.id,b);return b;
  };
  const lost:string[]=[];
  for(const e of engine.elements.values()){
    if(failed.has(e.id))continue;
    const dep=byId.get(e.id);if(!dep)continue;
    for(const id of e.supports){
      if(failed.has(id)||(!damaged.has(id)&&!damaged.has(e.id)))continue;
      const sup=byId.get(id);if(!sup||!engine.elements.get(id)?.structural)continue;
      const a=bounds(sup),b=bounds(dep);
      const margin=e.structural?.32:.18;
      const tolerance=[0,1,2].map(axis=>gap(a,b,axis)+margin);
      const possible=current(sup).some(x=>current(dep).some(y=>
        tolerance.every((t,axis)=>gap(x,y,axis)<=t)));
      if(!possible)lost.push(structuralConnectionId(id,e.id));
    }
  }
  return lost.sort();
}
