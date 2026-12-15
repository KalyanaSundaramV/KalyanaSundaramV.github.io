import { useMemo } from 'react';
import type { EnvironmentProp, Vec3 } from '@/lib/destruction';
import { ruralBuildingVariant } from './geometry';
import { RuralInstances, type RuralInstance } from './RuralInstances';

function hashRuralId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/** Original opaque frontage & 4-elevation rural art, confined to the reserved footprint.
 * Geometry is instanced per building for culling and disposed when the active scene exits. */
export function RuralBackgroundBuilding({prop}:{prop:EnvironmentProp}){
  const [w,h,d]=prop.scale;
  const variant=ruralBuildingVariant(prop),barn=variant==='barn',shed=variant==='shed';
  const seed=hashRuralId(prop.id);
  const items=useMemo(()=>{
    const boxes:RuralInstance[]=[];
    const box=(position:Vec3,scale:Vec3,color:string,rotation:Vec3=[0,0,0])=>boxes.push({position,scale,color,rotation});
    const cottagePalettes=['#d1c2a5','#c8b798','#d8ccb4'];
    const barnPalettes=['#a47b59','#966849','#8e5c42'];
    const plaster=barn?barnPalettes[seed%barnPalettes.length]:shed?'#95866d':cottagePalettes[seed%cottagePalettes.length];
    const roofBase=barn?(seed%2?'#88543e':'#7c4d3a'):(seed%2?'#aa704e':'#9a6246');
    const timber='#6f5139';
    const wallHeight=h*.76,half=w*.46,depth=d*.46,roofRise=shed?h*.11:h*.26;
    box([0,.16,0],[w*.96,.32,d*.94],'#9a9080');
    box([0,wallHeight/2+.16,0],[half*2,wallHeight-.24,depth*2],plaster);
    const pitch=Math.atan2(roofRise,half),sl=Math.hypot(roofRise,half);
    if(shed){
      box([0,wallHeight+.20,0],[w*.98,.17,d*.98],'#786d5d',[0,0,.09]);
      // Side firewood lean-to overhang on alternate sheds
      if(seed%2===0){
        box([half+.36,wallHeight*.52,0],[.72,.08,d*.78],'#6c6254',[0,0,-.22]);
        box([half+.32,.46,0],[.54,.58,d*.66],'#806244');
      }
    } else {
      for(const side of [-1,1]){
        const centerX=side*half/2,centerY=wallHeight+roofRise/2;
        box([centerX,centerY,0],[sl,.16,d*.98],roofBase,[0,0,-side*pitch]);
        // Tile/corrugation relief inside silhouette. No extra textures or alpha.
        const count=8;
        for(let k=0;k<count;k++){
          const x=side*(k+.5)*half/count,y=wallHeight+roofRise*(1-Math.abs(x)/half)+.09;
          box([x,y,0],[sl/count*.80,.03,d*.95],k%3?'#9a6248':'#805643',[0,0,-side*pitch]);
        }
        // Stepped gable cladding under roof, at front and rear.
        for(let k=0;k<5;k++){
          const x=side*(k+.5)*half/5,gh=Math.max(.05,roofRise*(1-Math.abs(x)/half));
          for(const z of [-depth,depth])box([x,wallHeight+gh/2-.035,z],[half/5*.98,gh,.10],barn?'#986b4e':'#c8b394');
        }
      }
      box([0,wallHeight+roofRise+.02,0],[.18,.15,d*.98],'#76543e');
    }
    // Foundation joints on both front & rear
    const jointCount=Math.max(5,Math.round(w/.55));
    for(let k=0;k<jointCount;k++){
      const x=-half+(k+.5)*half*2/jointCount;
      for(const sz of [-1,1]){
        box([x,.16,sz*(depth+.015)],[.035,.28,.025],'#6c695e');
      }
    }
    // Front door & framing
    const doorW=(barn?.48:shed?.55:.22)*w,doorH=wallHeight*.72;
    box([0,doorH/2+.32,depth+.025],[doorW,doorH,.065],barn?'#75533c':'#59634d');
    for(let i=1;i<5;i++)box([-doorW/2+i*doorW/5,doorH/2+.32,depth+.065],[.025,doorH*.92,.025],timber);
    if(barn){
      for(const side of [-1,1])box([side*doorW*.25,doorH/2+.32,depth+.095],[.10,doorH*.98,.05],timber,[0,0,side*.35]);
      // Hayloft loading shutter on front & rear gable
      for(const sz of [-1,1]){
        box([0,wallHeight+roofRise*.38,sz*(depth+.045)],[w*.18,roofRise*.44,.07],'#6f5139');
        box([0,wallHeight+roofRise*.38,sz*(depth+.085)],[w*.16,.05,.04],'#543d2b');
      }
      // Rear service door so rear barn elevation is detailed
      box([0,doorH*.44+.32,-(depth+.025)],[doorW*.76,doorH*.88,.065],'#6f4f39');
    }
    if(!barn&&!shed){
      // Front & rear shuttered cottage windows
      for(const sz of [-1,1]){
        for(const side of [-1,1]){
          const x=side*w*.30,y=wallHeight*.60;
          box([x,y,sz*(depth+.035)],[w*.15,h*.21,.075],'#718a87');
          for(const sign of [-1,1])box([x+sign*w*.095,y,sz*(depth+.075)],[w*.035,h*.23,.065],seed%2?'#626f50':'#685a47');
          box([x,y,sz*(depth+.085)],[.055,h*.21,.05],timber);
          box([x,y,sz*(depth+.085)],[w*.15,.055,.05],timber);
        }
      }
      // Side elevation cottage windows
      for(const sx of [-1,1]){
        box([sx*(half+.035),wallHeight*.60,0],[.075,h*.19,d*.18],'#718a87');
        box([sx*(half+.075),wallHeight*.60,0],[.05,h*.19,.05],timber);
      }
      // Entry canopy lintel over front door
      box([0,doorH+.38,depth+.22],[doorW*1.45,.11,.42],roofBase);
      // Stone chimney
      const x=(seed%2?1:-1)*w*.29,z=-d*.22;
      box([x,wallHeight+roofRise*.52,z],[.36,h*.44,.38],'#9a624b');
      box([x,wallHeight+roofRise*.52+h*.205,z],[.49,.13,.48],'#80756a');
    }
    if(shed){
      // Rear timber board door & window vent on sheds
      box([0,doorH*.42+.32,-(depth+.025)],[w*.28,doorH*.82,.06],'#685745');
    }
    for(const x of [-half,half])for(const z of [-depth,depth])box([x,wallHeight/2+.16,z],[.12,wallHeight,.12],timber);
    // Side siding board courses; inexpensive repeated boxes.
    for(let k=1;k<7;k++)for(const side of [-1,1])box([side*(half+.012),k*wallHeight/7,0],[.025,.038,d*.90],barn?'#805b44':'#b4a18a');
    return boxes;
  },[w,h,d,barn,shed,seed]);
  return <group name={`Rural-${variant}-${prop.id}`}><RuralInstances items={items} shadows /></group>;
}
