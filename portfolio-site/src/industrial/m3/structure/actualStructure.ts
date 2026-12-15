import type {BuildingPartSpec} from '../../../lib/destruction';
import {getPartBounds,partsTouch} from '../../../lib/structuralSupport';
import type {ElementKind,StructuralElement} from './types';

const BEARING=new Set<BuildingPartSpec['kind']>(['foundation','column','wall','beam','slab','roof']);
const isBearing=(p:BuildingPartSpec)=>BEARING.has(p.kind) &&
  // Existing industrial fire-escape handrail stanchions are authored as beam;
  // their small isolated upright geometry is trim, never a load-carrying girder.
  !(p.kind==='beam'&&p.scale[0]<.42&&p.scale[2]<.42&&p.scale[1]>.5);
const DENSITY={concrete:32,steel:21,brick:28,wood:13,glass:12,stone:35,tile:19} as const;
const COLUMN_STRESS={concrete:15500,steel:19500,brick:11500,stone:13500,wood:8500,glass:2500,tile:5000} as const;
const WALL_STRESS={concrete:3200,steel:4200,brick:2600,stone:3000,wood:1800,glass:900,tile:1600} as const;
const BEAM_STRESS={concrete:11500,steel:16500,brick:6500,stone:8000,wood:7500,glass:1500,tile:3500} as const;

type Bounds=ReturnType<typeof getPartBounds>;
const overlap=(a0:number,a1:number,b0:number,b1:number)=>
  Math.max(0,Math.min(a1,b1)-Math.max(a0,b0));
function adjacentHorizontal(a:Bounds,b:Bounds) {
  return overlap(a.min[0]-.12,a.max[0]+.12,b.min[0],b.max[0])>0 &&
    overlap(a.min[2]-.12,a.max[2]+.12,b.min[2],b.max[2])>0;
}
function directBearing(part:BuildingPartSpec,base:BuildingPartSpec,a:Bounds,b:Bounds) {
  if(!isBearing(base) || base.id===part.id)return false;
  if(base.position[1]>=part.position[1]-.08 &&
    !(base.kind==='column'&&['beam','slab','roof'].includes(part.kind)))return false;
  const vertical=a.min[1]-b.max[1];
  if(!adjacentHorizontal(a,b))return false;
  // Continuous columns pierce intermediate floor elevations: their heads are
  // above the beams, but welded collars provide real support at each storey.
  const throughColumn=base.kind==='column' &&
    b.min[1]<a.min[1]-.25 && b.max[1]>=a.min[1]-.15 &&
    ['beam','slab','roof'].includes(part.kind);
  if(!throughColumn && (vertical<-.62||vertical>.52))return false;
  if(part.kind==='column')return base.kind==='foundation'||base.kind==='column'||base.kind==='slab';
  if(part.kind==='wall')return ['foundation','slab','wall','beam'].includes(base.kind);
  if(part.kind==='slab'||part.kind==='roof')return ['foundation','column','wall','beam','slab'].includes(base.kind);
  if(part.kind==='beam')return ['foundation','column','wall','beam','slab'].includes(base.kind);
  return false;
}
function attachment(part:BuildingPartSpec,base:BuildingPartSpec,a:Bounds,b:Bounds) {
  if(base.id===part.id)return false;
  // A fixture may be physically fastened to another fixture, e.g. HVAC atop
  // its plinth, or a railing to a landing. These never become frame bearings.
  if(!isBearing(base)&&base.kind!=='detail'&&base.kind!=='beam')return false;
  if(!partsTouch(part,base))return false;
  if(part.kind==='window'||part.kind==='door')return base.kind==='wall'||base.kind==='beam';
  return isBearing(base) || base.position[1]<part.position[1]-.045;
}
function curtainWallAttachment(part:BuildingPartSpec,base:BuildingPartSpec,a:Bounds,b:Bounds) {
  if(base.id===part.id || !isBearing(base))return false;
  if(base.kind==='slab'||base.kind==='foundation') {
    // Anchor to the immediate supporting lower floor plate / podium directly below this pane.
    const gap=a.min[1]-b.max[1];
    if(gap<-.25||gap>.28)return false;
    return overlap(a.min[0]-.14,a.max[0]+.14,b.min[0],b.max[0])>.05 &&
      overlap(a.min[2]-.14,a.max[2]+.14,b.min[2],b.max[2])>.05;
  }
  if(base.kind==='column') {
    // Anchor to immediate same-storey flanking perimeter columns of this glazing bay.
    if(overlap(a.min[1],a.max[1],b.min[1],b.max[1])<.35)return false;
    return overlap(a.min[0]-.36,a.max[0]+.36,b.min[0],b.max[0])>0 &&
      overlap(a.min[2]-.36,a.max[2]+.36,b.min[2],b.max[2])>0;
  }
  return false;
}

/** Calibrated structural capacity derived from authored cross-sectional dimensions,
 * slenderness, and material compressive/flexural strength (same mass-equivalent units
 * as StructuralEngine). Keeps intact buildings solidly within safety factor while
 * preventing slim interior columns or solitary walls from carrying an entire shell.
 */
function calibratedCapacity(p:BuildingPartSpec,bearing:boolean):number {
  if(p.kind==='foundation') return 5e7;
  if(!bearing) return 1000;
  const sx=Math.max(.05,p.scale[0]);
  const sy=Math.max(.05,p.scale[1]);
  const sz=Math.max(.05,p.scale[2]);
  if(p.kind==='column') {
    const area=Math.max(.04,sx*sz);
    const minSide=Math.max(.2,Math.min(sx,sz));
    const slendernessRatio=sy/minSide;
    // Taller, slimmer columns buckle sooner under redistributed axial load.
    const slendernessFactor=Math.max(.62,Math.min(1.05,1.15-slendernessRatio*.014));
    const stress=COLUMN_STRESS[p.material]??11500;
    return Math.round(Math.max(1200,area*stress*slendernessFactor));
  }
  if(p.kind==='wall') {
    const area=Math.max(.08,sx*sz);
    const stress=WALL_STRESS[p.material]??2600;
    return Math.round(Math.max(950,area*stress));
  }
  if(p.kind==='beam') {
    const section=Math.max(.05,Math.min(sx,sz)*sy);
    const stress=BEAM_STRESS[p.material]??11000;
    return Math.round(Math.max(2200,section*stress));
  }
  if(p.kind==='slab') {
    return Math.round(Math.max(11000,sx*sz*Math.max(.2,sy)*380));
  }
  if(p.kind==='roof') {
    return Math.round(Math.max(8500,sx*sz*Math.max(.25,sy)*190));
  }
  return 1000;
}

/** Constructs the original bearing graph from authored parts only.
 * No synthetic foundation fallback. Elevation is measured from part geometry,
 * not list order or global Y, so it supports scaled/offset scene presets.
 * Ground-contacting walls/columns retain their real kind with `grounded: true`
 * so they remain subject to realistic axial overload checks.
 */
export function actualStructure(parts:readonly BuildingPartSpec[]):StructuralElement[] {
  const sorted=[...parts].sort((a,b)=>a.id.localeCompare(b.id));
  const bounds=new Map(sorted.map(p=>[p.id,getPartBounds(p)]));
  return sorted.map(p=>{
    const a=bounds.get(p.id)!;
    const bearing=isBearing(p);
    const isFoundation=p.kind==='foundation';
    const onSoil=a.min[1]<=.12 && a.min[1]>=-.38;
    const grounded=isFoundation||(onSoil&&(p.kind==='wall'||p.kind==='column'));
    let supports=grounded?[]:sorted.filter(q=>{
      const b=bounds.get(q.id)!;
      return bearing?directBearing(p,q,a,b):attachment(p,q,a,b);
    });
    // Curtain-wall glazing (e.g. Metro Core tower) spans between floor slabs and
    // perimeter steel columns without exterior masonry walls; anchor each pane
    // locally to its own bay's lower floor plate/podium and flanking columns.
    if(!grounded && !bearing && (p.kind==='window'||p.kind==='door') && supports.length===0) {
      supports=sorted.filter(q=>{
        const b=bounds.get(q.id)!;
        return curtainWallAttachment(p,q,a,b);
      });
    }
    // Prefer real masonry/window frames over accidental adjacent touches;
    // decorative pieces attach to a bounded number of structural anchors.
    if(!bearing) {
      const ranked=(q:BuildingPartSpec)=>{
        const priority=(p.kind==='window'||p.kind==='door')
          ? (q.kind==='wall'?0:q.kind==='slab'||q.kind==='foundation'?0:q.kind==='column'?1:2)
          : (p.kind==='detail'&&q.kind==='roof')?0:q.kind==='wall'?1:2;
        const dist=Math.hypot(p.position[0]-q.position[0],p.position[1]-q.position[1],p.position[2]-q.position[2]);
        return priority*100+dist;
      };
      supports.sort((x,y)=>ranked(x)-ranked(y)||x.id.localeCompare(y.id));
      supports.length=Math.min(supports.length,3);
    }
    const kind:ElementKind=isFoundation?'foundation':!bearing&&p.kind==='beam'?'trim':p.kind==='slab'?'floor':
      p.kind==='detail'?'trim':p.kind==='door'?'partition':p.kind;
    const volume=p.scale.reduce((product,value)=>product*Math.max(.01,value),1);
    const mass=Math.max(.06,volume)*DENSITY[p.material];
    return {id:p.id,kind,bay:Math.round(p.position[0]/3),
      level:p.level,mass,
      capacity:calibratedCapacity(p,bearing),
      integrity:1,supports:supports.map(s=>s.id),state:'intact',load:0,
      structural:bearing,position:[...p.position],size:[...p.scale],
      grounded,material:p.material,
      anchor:!bearing};
  });
}
