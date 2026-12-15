import type {BuildingPartSpec,ScenePreset} from '../../../lib/destruction';

/** Reference-derived interior overlay. Uses already transformed hero dimensions
 * so environment scale/offset changes cannot misalign the floor framing.
 * Every piece is an ordinary BuildingPartSpec handled by existing fracture,
 * hit-testing, collision, debris, contracts and HUD logic.
 */
export function withHeroInteriors(scene:ScenePreset,original:readonly BuildingPartSpec[]):BuildingPartSpec[] {
  if(scene.id!=='industrial'||original.some(p=>p.id.startsWith('m31f-')))return [...original];
  const slabs=original.filter(p=>p.kind==='slab').sort((a,b)=>a.position[1]-b.position[1]);
  const interiors=original.filter(p=>p.kind==='column' && p.scale[0]<.56 && p.scale[2]<.56)
    .sort((a,b)=>a.position[0]-b.position[0]);
  if(slabs.length<3||interiors.length<4)return [...original];
  const xs=[...new Set(interiors.map(p=>p.position[0]))].sort((a,b)=>a-b);
  const zs=[...new Set(interiors.map(p=>p.position[2]))].sort((a,b)=>a-b);
  if(xs.length!==2||zs.length!==2) return [...original];
  const [left,right]=xs,[back,front]=zs;
  const parts:BuildingPartSpec[]=[...original];
  const add=(id:string,kind:BuildingPartSpec['kind'],position:[number,number,number],
    scale:[number,number,number],material:BuildingPartSpec['material'],
    color:string,level:number)=>{
    parts.push({id:`m31f-${id}`,kind,shape:'box',position,scale,
      rotation:[0,0,0],color,material,level,fragmentCount:2});
  };
  // Exposed bearing lattice on the undersides of the existing slab plates:
  // the old solid concrete slabs are preserved (no z-fighting/copying).
  for(let l=1;l<slabs.length;l++) {
    const slab=slabs[l],under=slab.position[1]-slab.scale[1]/2;
    const y=under-.16;
    for(let row=0;row<2;row++) {
      const z=zs[row];
      add(`girder-x-${l}-${row}`,'beam',[(left+right)/2,y,z],
        [right-left+.42,.24,.25],'steel','#68747b',slab.level);
    }
    for(let col=0;col<2;col++) {
      const x=xs[col];
      add(`girder-z-${l}-${col}`,'beam',[x,y,(back+front)/2],
        [.25,.24,front-back+.42],'steel','#58636b',slab.level);
    }
    for(let j=1;j<=4;j++) {
      const x=left+(right-left)*j/5;
      add(`joist-${l}-${j}`,'beam',[x,under-.065,(back+front)/2],
        [.13,.10,front-back+.2],'steel','#778185',slab.level);
    }
    for(let x=0;x<2;x++)for(let z=0;z<2;z++) {
      add(`gusset-${l}-${x}-${z}`,'detail',[xs[x],y-.025,zs[z]],
        [.43,.32,.43],'steel','#8c9599',slab.level);
    }
  }
  // Internal room divisions start on the slab, not at world origin. Storey
  // heights come from authored elevations, and openings keep routes usable.
  for(let l=0;l<slabs.length-1;l++){
    const base=slabs[l].position[1]+slabs[l].scale[1]/2;
    const cap=slabs[l+1].position[1]-slabs[l+1].scale[1]/2;
    const roomHeight=Math.max(.4,cap-base-.22);
    add(`partition-${l}`,'detail',[(left+right)/2+.65,base+roomHeight/2+.04,(back+front)/2],
      [Math.min(2.3,(right-left)*.34),roomHeight,.12],'concrete','#b0b1a7',slabs[l].level);
    const stepCount=6;
    const startX=left+.65;
    const z=back+.8;
    for(let i=0;i<stepCount;i++){
      const t=(i+1)/stepCount;
      add(`stair-tread-${l}-${i}`,'detail',[startX+t*2.55,base+t*(cap-base)-.11,z],
        [.65,.16,1.18],'concrete','#8b8e89',slabs[l].level);
    }
    add(`stair-stringer-${l}`,'detail',[startX+1.25,(base+cap)/2,z+.58],
      [.13,cap-base+.12,.12],'steel','#626c70',slabs[l].level);
  }
  // Embedded rebar becomes visible through local fractures in the existing
  // columns. Thin rods do not become artificial load-bearing graph members.
  for(let i=0;i<interiors.length;i++){
    const c=interiors[i];
    for(const sign of [-1,1] as const) {
      add(`rebar-${i}-${sign}`,'detail',
        [c.position[0]+sign*.115,c.position[1],c.position[2]+sign*.115],
        [.052,c.scale[1]-.24,.052],'steel','#976e51',c.level);
    }
  }
  return parts;
}
