/** Screen-space greedy bubble packing, independent of THREE and GPU postprocessing. */
export interface ScreenBubble {
  id:string; x:number; y:number; width:number; height:number;
}
export interface PlacedBubble extends ScreenBubble {left:number;top:number;}
export interface ScreenBounds {left:number;top:number;width:number;height:number;}
export function layoutCallouts(
  candidates:readonly ScreenBubble[],bounds:ScreenBounds,maxCount:number
):PlacedBubble[]{
  const placed:PlacedBubble[]=[];
  const right=bounds.left+bounds.width,bottom=bounds.top+bounds.height;
  for(const c of candidates){
    if(placed.length>=maxCount)break;
    if(!Number.isFinite(c.x)||!Number.isFinite(c.y))continue;
    const width=Math.min(c.width,bounds.width-12);
    const height=Math.min(c.height,bounds.height-10);
    if(width<=0||height<=0)continue;
    const left=Math.max(bounds.left+6,Math.min(right-width-6,c.x-width/2));
    let top=Math.max(bounds.top+5,Math.min(bottom-height-5,c.y-height-13));
    for(let attempt=0;attempt<8;attempt++){
      const overlaps=placed.some(p=>
        left<p.left+p.width+8 && left+width+8>p.left &&
        top<p.top+p.height+7 && top+height+7>p.top);
      if(!overlaps){placed.push({...c,left,top,width,height});break;}
      top-=height+7;
      if(top<bounds.top+4)break;
    }
  }
  return placed;
}
