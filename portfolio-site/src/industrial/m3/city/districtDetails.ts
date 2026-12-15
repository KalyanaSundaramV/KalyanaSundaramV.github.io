import { type Parcel, M3_PARCELS } from "./parcels";
import { M3_ROAD_GRAPH, type DistrictRoadGraph, roadElevation, tangentAt } from "./roadGraph";
import { type CityBox, type CityYard, type CityStreetFixture,
  M31_CITY_YARDS,M31_STREET_FIXTURES } from "./cityLayout";

export type DistrictDecor = {
  windows:CityBox[]; metal:CityBox[]; trim:CityBox[];
  fixtures:CityBox[]; vegetation:CityBox[]; grates:CityBox[];
  yard:CityBox[]; utility:CityBox[];
  hydrants:CityBox[]; signs:CityBox[]; bollards:CityBox[];
  utilityPoles:CityBox[]; barriers:CityBox[];
};
export function localBox(p:Parcel,x:number,y:number,z:number,
  w:number,h:number,d:number,color:string):CityBox{
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  return {position:[p.center[0]+x*c+z*s,p.center[1]+y,
    p.center[2]-x*s+z*c],scale:[w,h,d],yaw:p.yaw,color};
}
function appendBuilding(p:Parcel,i:number,out:DistrictDecor){
  const w=p.widthM,d=p.depthM,h=p.heightM;
  const garage=p.kind==="warehouse"||p.kind==="depot"||p.kind==="workshop";
  const doorW=garage?Math.min(3.9,w*.52):Math.min(1.7,w*.28);
  const front=-d*.5-.072,rear=d*.5+.072;
  const push=(key:keyof DistrictDecor,x:number,y:number,z:number,
    sx:number,sy:number,sz:number,color:string)=>{
    out[key].push(localBox(p,x,y,z,sx,sy,sz,color));
  };
  const height=Math.min(h-1.0,3.45);
  // Pilasters and lintels put rhythm on long warehouse elevations.
  const count=Math.max(3,Math.round(w/2.1));
  const cladding=i%3===0?"#c0aa95":i%3===1?"#938c7e":"#b39c87";
  for(let k=0;k<=count;k++){
    const x=-w*.5+k*w/count;
    push("trim",x,h*.50,front,.12,h*.90,.16,cladding);
    push("trim",x,h*.50,rear,.12,h*.86,.12,cladding);
  }
  push("trim",0,h-.30,front,w*.94,.20,.24,"#777c76");
  push("trim",0,h-.30,rear,w*.94,.19,.22,"#7d8179");
  for(const side of [-1,1]){
    push("trim",side*(w*.5+.03),h-.34,0,.18,.21,d*.95,"#8e8879");
    for(let z=-d*.34;z<d*.4;z+=Math.max(2,d*.33)){
      push("trim",side*(w*.5+.056),h*.48,z,.10,h*.85,.15,cladding);
      push("windows",side*(w*.5+.082),Math.min(h-.94,2.55),z,
        .065,.83,Math.min(1.18,d*.23),"#647c80");
      push("trim",side*(w*.5+.096),Math.min(h-1.4,2.06),z,
        .16,.11,1.25,"#c8bca8");
    }
  }
  const facadeBays=Math.max(2,Math.floor(w/2.25));
  for(let k=0;k<facadeBays;k++){
    const x=-w*.5+(k+.5)*w/facadeBays;
    if(Math.abs(x)<doorW*.5+.45)continue;
    for(const at of [front,rear]){
      push("windows",x,height,at,
        Math.min(1.25,w/facadeBays*.66),.96,.08,
        at===front?"#698387":"#72888a");
      push("trim",x,height-.52,at-.04,
        Math.min(1.37,w/facadeBays*.70),.12,.22,"#d2c3aa");
      push("metal",x,height+.50,at,
        Math.min(1.27,w/facadeBays*.70),.06,.12,"#485c5f");
    }
  }
  if(garage){
    push("metal",0,1.46,front-.055,doorW,2.85,.14,
      i%2?"#617374":"#57686b");
    // Horizontally ribbed sliding doors, handles, warning stripe.
    for(let j=0;j<7;j++)push("trim",0,.24+j*.38,front-.14,
      doorW*.94,.034,.055,"#8b9895");
    push("trim",doorW*.35,1.25,front-.17,.055,.53,.13,"#c5b28e");
    push("fixtures",0,.12,front-.57,doorW+.50,.21,.95,"#a5a096");
    push("trim",0,3.04,front-.40,doorW+.74,.15,.72,"#bba583");
    for(const s of [-1,1]){
      push("fixtures",s*(doorW*.5+.15),1.2,front-.24,
        .11,2.15,.14,"#72756a");
      push("fixtures",s*(doorW*.5+.22),2.8,front-.33,
        .18,.20,.20,"#e3ca95");
    }
  }else{
    push("metal",0,1.13,front-.08,doorW,2.18,.13,"#635e56");
    push("trim",0,2.35,front-.32,doorW+.78,.18,.64,"#c1a480");
    if(p.kind==="shop"){
      push("windows",-w*.3,1.55,front-.045,w*.23,1.65,.085,"#698991");
      push("windows",w*.3,1.55,front-.045,w*.23,1.65,.085,"#698991");
      push("trim",0,3.09,front-.15,w*.84,.28,.2,"#a68269");
    }
  }
  if(p.kind==="silo"){
    // Sparse bands/pipe riser identify a process tank rather than a generic box.
    for(const y of [h*.24,h*.53,h*.82])
      push("metal",0,y,-d*.5-.09,w*.92,.10,.14,"#8c9189");
    push("metal",w*.29,h*.46,front,.14,h*.73,.15,"#b5a28a");
  }
  // Roof mechanics and raised vents occupy a shared muted material palette.
  push("metal",w*.23,h+.23,-d*.15,Math.min(1.7,w*.23),.44,
    Math.min(1.4,d*.27),"#657779");
  push("metal",w*.23,h+.66,-d*.15,Math.min(1.1,w*.18),.45,
    Math.min(.92,d*.19),"#88918d");
  for(let j=0;j<3;j++)push("metal",-w*.28+j*.85,h+.26,d*.26,
    .51,.37,.52,"#7c8787");
  if(i%4===0){
    push("metal",-w*.3,h+.85,-d*.20,.43,1.65,.48,"#806e62");
    push("trim",-w*.3,h+1.7,-d*.20,.68,.12,.66,"#a3a095");
  }
  if(i%3===1){
    // A believable downpipe anchored along a wall, reaching the gutter.
    push("metal",w*.43,h*.47,front-.10,.12,h*.95,.14,"#657474");
    push("metal",w*.43,.19,front-.32,.14,.14,.48,"#657474");
  }
}
function yardBox(y:CityYard,x:number,yy:number,z:number,
  w:number,h:number,d:number,color:string):CityBox{
  const c=Math.cos(y.yaw),s=Math.sin(y.yaw);
  return {position:[y.center[0]+x*c+z*s,yy,
    y.center[2]-x*s+z*c],scale:[w,h,d],yaw:y.yaw,color};
}
function appendYard(y:CityYard,index:number,out:DistrictDecor){
  const w=y.widthM,d=y.depthM;
  out.yard.push(yardBox(y,0,.077,0,w,.11,d,
    index%2?"#999387":"#a39b8b"));
  // Two rear fences and a back fence; leave the building-side apron open.
  for(const s of [-1,1]){
    out.metal.push(yardBox(y,s*(w/2-.05),.83,0,.09,1.52,d-.15,"#758079"));
    for(let k=0;k<4;k++)
      out.metal.push(yardBox(y,s*(w/2-.05),.81,-d*.36+k*d*.24,
        .15,1.55,.17,"#6d7974"));
  }
  out.metal.push(yardBox(y,0,.85,d*.48,w,.08,.10,"#77847f"));
  for(let k=0;k<5;k++)out.metal.push(yardBox(y,-w*.43+k*w*.215,
    .76,d*.48,.12,1.50,.14,"#64726f"));
  // Container, scrap cages, pallets and a realistic metal dumpster.
  out.fixtures.push(yardBox(y,-w*.21,.44,d*.13,w*.34,.80,d*.38,
    index%2?"#667b78":"#927b61"));
  for(let k=0;k<5;k++)out.trim.push(yardBox(y,-w*.21,.13+k*.12,
    d*.13,w*.34,.042,d*.36,"#9f9785"));
  out.fixtures.push(yardBox(y,w*.25,.55,d*.18,w*.30,.96,d*.30,"#586e6f"));
  out.trim.push(yardBox(y,w*.25,1.07,d*.18,w*.32,.12,d*.32,"#9ba59e"));
  if(index%2===0){
    out.fixtures.push(yardBox(y,w*.12,.27,-d*.27,w*.22,.42,d*.23,"#998774"));
  }
}
function appendStreets(fixtures:readonly CityStreetFixture[],
  graph:DistrictRoadGraph,out:DistrictDecor){
  for(const item of fixtures) {
    const x=item.x,z=item.z,y=item.y;
    if(item.kind==="shrub"){
      out.vegetation.push({position:[x,y+.42,z],
        scale:[.87,.90,.82],color:item.id.length%2?"#778768":"#838b71"});
      continue;
    }
    if(item.kind==="lamp"){
      const edge=graph.edges.find(e=>e.id===item.roadId)!;
      const mid=edge.centerline[Math.floor(edge.centerline.length/2)];
      const toRoad:[number,number]=[mid[0]-x,mid[2]-z];
      const len=Math.hypot(...toRoad)||1;
      const nx=toRoad[0]/len,nz=toRoad[1]/len;
      const yaw=-Math.atan2(nz,nx);
      out.utility.push({position:[x,y+2.75,z],scale:[.18,5.5,.19],
        color:"#666f6d"});
      out.utility.push({position:[x+nx*.46,y+5.34,z+nz*.46],
        scale:[1.05,.11,.12],yaw,color:"#71817e"});
      out.trim.push({position:[x+nx*.9,y+5.28,z+nz*.9],
        scale:[.38,.11,.33],color:"#efd0a1"});
      out.utility.push({position:[x,y+.40,z],scale:[.31,.72,.30],color:"#77766b"});
      continue;
    }
    if(item.kind==="hydrant"){
      const yaw=item.yaw??0;
      // Flanged base, red barrel, bronze top bonnet, side hose ports
      out.hydrants.push({position:[x,y+.05,z],scale:[.34,.10,.34],color:"#86796b"});
      out.hydrants.push({position:[x,y+.42,z],scale:[.26,.65,.26],color:"#b83e32"});
      out.hydrants.push({position:[x,y+.78,z],scale:[.18,.14,.18],color:"#caa152"});
      out.hydrants.push({position:[x,y+.46,z],scale:[.46,.12,.12],yaw,color:"#887c6e"});
      continue;
    }
    if(item.kind==="sign"){
      const yaw=item.yaw??0;
      const isYield=item.variant==="yield";
      // Galvanized steel post, back clamp, sign face
      out.signs.push({position:[x,y+1.35,z],scale:[.06,2.7,.06],color:"#727e7a"});
      out.signs.push({position:[x,y+2.15,z],scale:[.56,.56,.02],yaw,color:"#353938"});
      out.signs.push({position:[x,y+2.15,z],scale:[.52,.52,.03],yaw,
        color:isYield?"#cca038":"#d6d2c4"});
      continue;
    }
    if(item.kind==="utilityPole"){
      const yaw=item.yaw??0;
      // Heavy timber pole, cross arm, ceramic insulators, transformer cylinder
      out.utilityPoles.push({position:[x,y+3.3,z],scale:[.24,6.6,.24],color:"#524a42"});
      out.utilityPoles.push({position:[x,y+6.1,z],scale:[1.8,.12,.12],
        yaw:yaw+Math.PI/2,color:"#453e37"});
      for(const off of [-.65, 0, .65]){
        out.utilityPoles.push({position:[x+Math.cos(yaw)*off,y+6.24,z-Math.sin(yaw)*off],
          scale:[.08,.16,.08],color:"#d8d5cb"});
      }
      out.utilityPoles.push({position:[x+.25,y+4.9,z],scale:[.42,.76,.42],color:"#5e6967"});
      continue;
    }
    if(item.kind==="bollard"){
      // Heavy cast steel safety bollard with amber hazard stripe collar
      out.bollards.push({position:[x,y+.45,z],scale:[.20,.90,.20],color:"#3a3f3e"});
      out.bollards.push({position:[x,y+.78,z],scale:[.22,.16,.22],color:"#cca038"});
      continue;
    }
    if(item.kind==="barrier"){
      const yaw=item.yaw??0;
      // Corrugated W-beam highway/canal guardrail
      out.barriers.push({position:[x,y+.42,z],scale:[.12,.85,.12],color:"#545c5a"});
      out.barriers.push({position:[x,y+.56,z],scale:[3.4,.32,.08],yaw,color:"#85908b"});
      continue;
    }
  }
  // Roadside drainage grates share the curb's physical orientation.
  for(let e=0;e<graph.edges.length;e++){
    const edge=graph.edges[e];if(e%2!==0)continue;
    const path=edge.centerline;
    for(let k=5;k<path.length-5;k+=8){
      const tan=tangentAt(path,k),side=e%4===0?1:-1;
      const off=edge.widthM*.5+.16;
      const x=path[k][0]-tan[1]*side*off;
      const z=path[k][2]+tan[0]*side*off;
      out.grates.push({position:[x,roadElevation(x,z)+.052,z],
        scale:[.52,.027,.32],yaw:-Math.atan2(tan[1],tan[0]),
        color:"#4f5a58"});
    }
  }
}
export function createDistrictDecor(
  parcels:readonly Parcel[]=M3_PARCELS,
  graph:DistrictRoadGraph=M3_ROAD_GRAPH,
  yards:readonly CityYard[]=M31_CITY_YARDS,
  fixtures:readonly CityStreetFixture[]=M31_STREET_FIXTURES,
):DistrictDecor{
  const result:DistrictDecor={
    windows:[],metal:[],trim:[],fixtures:[],vegetation:[],grates:[],yard:[],
    utility:[],hydrants:[],signs:[],bollards:[],utilityPoles:[],barriers:[],
  };
  parcels.forEach((p,i)=>appendBuilding(p,i,result));
  yards.forEach((y,i)=>appendYard(y,i,result));
  appendStreets(fixtures,graph,result);
  // Subdued shrubs on usable leftover verges, away from any navigation route.
  for(let i=0;i<yards.length;i++){
    const y=yards[i];
    if(i%2===0){
      const c=Math.cos(y.yaw),s=Math.sin(y.yaw),lx=y.widthM*.48,lz=y.depthM*.44;
      result.vegetation.push({position:[
        y.center[0]+lx*c+lz*s,.60,y.center[2]-lx*s+lz*c],
        scale:[.90,1.06,.81],color:i%4?"#738267":"#8a8c6b"});
    }
  }
  return result;
}
export const M31_DISTRICT_DECOR=createDistrictDecor();
