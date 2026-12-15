import type {StructuralElement,ElementKind} from './types';
export interface BlueprintOptions { bays?:number; levels?:number; bayWidth?:number; levelHeight?:number; }
export function industrialBlueprint(o:BlueprintOptions={}):StructuralElement[]{
 const bays=o.bays??4, levels=o.levels??3, width=o.bayWidth??5, height=o.levelHeight??3.5;
 const a:StructuralElement[]=[];
 function add(id:string,kind:ElementKind,bay:number,level:number,supports:string[],mass:number,capacity:number,structural=true,position:[number,number,number]=[bay*width,level*height,0],size:[number,number,number]=[1,1,1]){
 a.push({id,kind,bay,level,supports,mass,capacity,integrity:1,state:'intact',load:0,structural,position,size});}
 for(let b=0;b<=bays;b++)add(`F${b}`,'foundation',b,0,[],0,1e8,true,[b*width,-0.4,0],[2,0.8,2]);
 for(let l=0;l<levels;l++){
  for(let b=0;b<=bays;b++)add(`C${l}-${b}`,'column',b,l,[l===0?`F${b}`:`C${l-1}-${b}`],3,200,true,[b*width,l*height+height/2,0],[0.6,height,0.6]);
  for(let b=0;b<bays;b++){
   const ends=[`C${l}-${b}`,`C${l}-${b+1}`];
   add(`G${l}-${b}`,'girder',b,l,ends,2,15,true,[(b+0.5)*width,(l+1)*height,0],[width,0.5,0.6]);
   add(`B${l}-${b}`,'beam',b,l,ends,1.5,12,true,[(b+0.5)*width,(l+1)*height,1.5],[width,0.35,0.35]);
   add(`J${l}-${b}`,'joist',b,l,[`G${l}-${b}`,`B${l}-${b}`],0.6,60,true,[(b+0.5)*width,(l+1)*height,0.7],[width,0.2,0.2]);
   add(`S${l}-${b}`,'floor',b,l,[`G${l}-${b}`,`B${l}-${b}`,`J${l}-${b}`],4,60,true,[(b+0.5)*width,(l+1)*height,0.7],[width,0.25,3]);
   add(`W${l}-${b}`,'wall',b,l,[`S${l}-${b}`,`C${l}-${b}`],1.5,3,true,[(b+0.5)*width,l*height+height/2,-1.5],[width,height,0.25]);
   add(`P${l}-${b}`,'partition',b,l,[`S${l}-${b}`],0.4,0.1,false,[(b+0.5)*width,l*height+height/2,0.5],[0.12,height,2]);
   add(`T${l}-${b}`,'ceiling',b,l,[`S${l}-${b}`],0.2,0.1,false,[(b+0.5)*width,(l+1)*height-0.35,0.7],[width,0.1,3]);
   add(`R${l}-${b}`,'rebar',b,l,[`C${l}-${b}`],0.05,0.1,false,[b*width,l*height+height/2,0],[0.07,height,0.07]);
   add(`X${l}-${b}`,'pipe',b,l,[`S${l}-${b}`],0.15,0.1,false,[(b+0.5)*width,(l+1)*height-0.5,1],[width,0.12,0.12]);
   add(`N${l}-${b}`,'window',b,l,[`W${l}-${b}`],0.1,0.1,false,[(b+0.5)*width,l*height+height/2,-1.7],[1.4,1.2,0.1]);
  }
  add(`STAIR${l}`,'stair',0,l,[`S${l}-0`],0.6,0.1,false,[width*0.5,l*height+height/2,1],[2,height,1]);
  add(`SHAFT${l}`,'shaft',bays-1,l,[`S${l}-${bays-1}`],0.3,0.1,false,[(bays-0.5)*width,l*height+height/2,1],[1,height,1]);
 }
 for(let b=0;b<bays;b++){add(`ROOF${b}`,'roof',b,levels,[`C${levels-1}-${b}`,`C${levels-1}-${b+1}`,`G${levels-1}-${b}`],2,60,true,[(b+0.5)*width,levels*height+0.3,0],[width,0.35,3]);add(`HVAC${b}`,'machine',b,levels,[`ROOF${b}`],0.8,0.1,false,[(b+0.5)*width,levels*height+0.9,0],[1.4,0.8,1]);}
 return a;
}
