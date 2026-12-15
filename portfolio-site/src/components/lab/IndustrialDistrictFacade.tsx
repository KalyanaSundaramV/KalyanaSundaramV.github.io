import { useLayoutEffect, useMemo, useRef } from "react";
import {
  BoxGeometry, BufferGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute,
  MeshStandardMaterial, Object3D, Shape, type InstancedMesh,
} from "three";
import { industrialSurface } from "@/components/lab/industrialTextures";
import type { EnvironmentProp } from "@/lib/destruction";

/**
 * M2.6 background industrial kit: seven real footprints inside the
 * original prop bounds. All background buildings remain non-physics scenery.
 * A shared set of instanced window meshes avoids per-window draw calls.
 */
type Point = [number, number];
const prismBox = new BoxGeometry(1, 1, 1);
const LOD_COLORS = {
  brick: "#af7966", plaster: "#c5b59e", concrete: "#a7ac9f",
  trim: "#d0bda1", glass: "#577381", steel: "#687880",
};
function footprint(w: number, d: number, variant: number): Point[] {
  const x=w/2, z=d/2, c=Math.min(x,z)*0.35;
  switch(variant%7){
    case 1: return [[-x+c,-z],[x-c,-z],[x,-z+c],[x,z-c],[x-c,z],[-x+c,z],[-x,z-c],[-x,-z+c]];
    case 2: return [[-x,-z],[x*0.2,-z],[x*0.2,-z*0.1],[x,-z*0.1],[x,z],[-x,z]];
    case 3: return [[-x,-z],[x*0.18,-z],[x*0.18,-z*.72],[x,-z*.72],[x,z*.62],[x*.55,z*.62],[x*.55,z],[-x,z]];
    case 4: return [[-x*.63,-z],[x*.63,-z],[x,-z*.52],[x,z*.52],[x*.63,z],[-x*.63,z],[-x,z*.52],[-x,-z*.52]];
    case 5: return [[-x,-z],[x*.52,-z],[x,-z*.52],[x,z*.72],[x*.55,z],[-x*.70,z],[-x,z*.55]];
    case 6: return [[-x*.68,-z],[x,-z],[x,z*.35],[x*.65,z],[-x,z],[-x,-z*.58]];
    default:return [[-x,-z],[x,-z],[x,z],[-x,z]];
  }
}
function createPrism(points: Point[], height: number) {
  const shape = new Shape();
  // ExtrudeGeometry's local Y points to negative world Z after rotation.
  points.forEach(([x,z],i)=>i===0?shape.moveTo(x,-z):shape.lineTo(x,-z));
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape,{
    depth:height,bevelEnabled:false,curveSegments:4,steps:1
  });
  geometry.rotateX(-Math.PI/2);
  geometry.computeVertexNormals();
  return geometry;
}
function createBarrel(w:number,d:number,h:number){
  const vertex:number[]=[],indices:number[]=[];
  const n=12;
  for(let i=0;i<=n;i++){
    const t=i/n;
    const x=(t-.5)*w;
    const y=h+0.10+Math.sin(Math.PI*t)*Math.min(w*.25,1.8);
    vertex.push(x,y,-d*.5,x,y,d*.5);
    if(i<n){
      const k=2*i;
      indices.push(k,k+1,k+2,k+2,k+1,k+3);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(vertex,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
type Decoration = {position:[number,number,number];rotation:[number,number,number];scale:[number,number,number]};
function wallWindows(points: Point[],h:number,w:number,d:number){
  const windows:Decoration[]=[];
  const trim:Decoration[]=[];
  const floors=Math.max(2,Math.min(5,Math.floor(h/2.35)));
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(len<1.55)continue;
    const nX=dz/len,nZ=-dx/len;
    const angle=Math.atan2(nX,nZ),bays=Math.max(1,Math.floor(len/2.0));
    for(let floor=0;floor<floors;floor++){
      const y=(floor+.54)/floors*h;
      if(y>h-.48)continue;
      for(let bay=0;bay<bays;bay++){
        // Keep the main storefront threshold visibly distinct.
        if(floor===0 && i===0 && bay===Math.floor(bays/2))continue;
        const t=(bay+.5)/bays;
        const x=a[0]+dx*t+nX*.055,z=a[1]+dz*t+nZ*.055;
        const width=Math.min(.82,len/bays*.56);
        windows.push({position:[x,y,z],rotation:[0,angle,0],scale:[width,.78,.075]});
        trim.push({position:[x,y-.43,z+nZ*.08],rotation:[0,angle,0],scale:[width+.16,.095,.23]});
      }
    }
  }
  return {windows,trim};
}
function Instances({items,material}: {items:Decoration[];material:MeshStandardMaterial}){
  const ref=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    if(!ref.current)return;
    const dummy=new Object3D();
    items.forEach((item,i)=>{
      dummy.position.set(...item.position);
      dummy.rotation.set(...item.rotation);
      dummy.scale.set(...item.scale);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i,dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate=true;
    ref.current.computeBoundingSphere();
  },[items]);
  if(!items.length)return null;
  return <instancedMesh ref={ref} args={[prismBox,material,items.length]} castShadow={false} receiveShadow/>;
}
const windowMaterial=new MeshStandardMaterial({color:LOD_COLORS.glass,metalness:.06,roughness:.52});
const sillMaterial=new MeshStandardMaterial({color:LOD_COLORS.trim,roughness:.94});
const rooftopMetal=new MeshStandardMaterial({color:LOD_COLORS.steel,metalness:.32,roughness:.74});
const pipeColor=new MeshStandardMaterial({color:"#8a7868",roughness:.85});
const roofMetal=new MeshStandardMaterial({color:"#8b8e88",roughness:.9,side:DoubleSide});
export function IndustrialDistrictFacade({prop}:{prop:EnvironmentProp}){
  const [width,height,depth]=prop.scale;
  const seed=Number(prop.id.match(/\d+$/)?.[0]??0);
  const variant=(seed*5+Math.floor(width))%7;
  const points=useMemo(()=>footprint(width,depth,variant),[width,depth,variant]);
  const geometry=useMemo(()=>createPrism(points,height),[points,height]);
  const barrel=useMemo(()=>variant===0?createBarrel(width*.97,depth*.97,height):null,[variant,width,depth,height]);
  const details=useMemo(()=>wallWindows(points,height,width,depth),[points,height,width,depth]);
  // Neighborhood variations are deliberately broader than 3 repeating
  // materials: soot-stained ochre, weathered red brick, limewash, and steel.
  const districtPalette = [
    "#a96a57", "#d2b99a", "#98a6a3", "#b38469",
    "#c8a88a", "#8f9997", "#bd8067", "#e0c7aa",
    "#ac9e86", "#ad715b", "#a8b1a6", "#c49779",
    "#8c8d86", "#d9b38f", "#a97561", "#c5c0ac",
  ];
  const facadeColor = districtPalette[(seed * 7 + variant) % districtPalette.length];
  const wallMaterial=useMemo(()=>new MeshStandardMaterial({
    color:facadeColor,
    map:industrialSurface(variant%3===0?"brick":variant%3===1?"plaster":"concrete"),
    roughness:.92,side:DoubleSide
  }),[facadeColor,variant]);
  // Cap and sides use the same brick/plaster material. Roof cap and coping are separate.
  const roof=useMemo(()=>createPrism(points,.15),[points]);
  const avgRoofHeight=height+.16;
  const frontage=points[0],next=points[1];
  const frontCenter=[(frontage[0]+next[0])/2,(frontage[1]+next[1])/2] as Point;
  const doorW=Math.min(1.45,Math.hypot(next[0]-frontage[0],next[1]-frontage[1])*.25);
  const frontNorm:[number,number]=[0,-1];
  const frontAngle=Math.atan2(frontNorm[0],frontNorm[1]);
  // Shared geometric primitives are disposed only when this unique building is removed.
  // Shared static materials are intentionally left alive across presets.
  return <group>
    <mesh geometry={geometry} material={wallMaterial} castShadow receiveShadow/>
    <mesh geometry={roof} position={[0,height,0]} material={roofMetal} receiveShadow/>
    <Instances items={details.windows} material={windowMaterial}/>
    <Instances items={details.trim} material={sillMaterial}/>
    {points.map((a,i)=>{
      const b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      return <mesh key={i} position={[(a[0]+b[0])/2,avgRoofHeight+.18,(a[1]+b[1])/2]} rotation={[0,-Math.atan2(dz,dx),0]} castShadow={false}>
        <boxGeometry args={[len,.38,.19]}/>
        <meshStandardMaterial color={i%2?"#b3a18e":"#aa9986"} roughness={.97}/>
      </mesh>
    })}
    {/* Setback service apron and loose equipment break up rigid block edges. */}
    {seed % 4 !== 0 && <mesh position={[0,.035,-depth*.5-.46]}>
      <boxGeometry args={[width*.79,.065,.78]}/>
      <meshStandardMaterial color={seed%2?"#9d9489":"#8d8e87"} roughness={.99}/>
    </mesh>}
    {seed%3===0 && <group position={[width*.37,.09,-depth*.40]}>
      <mesh position={[0,.45,0]}>
        <boxGeometry args={[.9,.85,.73]}/>
        <meshStandardMaterial color="#8c755f" roughness={.95}/>
      </mesh>
      <mesh position={[0,.94,0]}>
        <boxGeometry args={[.98,.08,.78]}/>
        <meshStandardMaterial color="#6c716d" roughness={.8}/>
      </mesh>
    </group>}
    {/* Slender structural front entrance; the store opening is in the same footprint. */}
    <mesh position={[frontCenter[0],1.1,frontCenter[1]-.13]} rotation={[0,frontAngle,0]}>
      <boxGeometry args={[doorW,2.1,.13]}/>
      <meshStandardMaterial color={variant%2?"#465c61":"#765a4e"} roughness={.74}/>
    </mesh>
    <mesh position={[frontCenter[0],2.32,frontCenter[1]-.51]} rotation={[0,frontAngle,0]}>
      <boxGeometry args={[Math.min(width*.56,4.5),.17,.75]}/>
      <meshStandardMaterial color={variant%3===0?"#a17c61":"#9b8d76"} roughness={.92}/>
    </mesh>
    {barrel&&<mesh geometry={barrel} material={roofMetal} castShadow={false} receiveShadow/>}
    {variant===6&&Array.from({length:3},(_,i)=>
      <group key={i} position={[-width*.3+i*width*.3,height,0]}>
        <mesh position={[0,.65,0]} rotation={[0,0,-.25]}>
          <boxGeometry args={[width*.30,.15,depth*.85]}/>
          <meshStandardMaterial color="#8b7770" roughness={.93}/>
        </mesh>
      </group>
    )}
    {(variant===2||variant===3)&&
      <mesh position={[-width*.28,height+.62,-depth*.28]} castShadow={false}>
        <boxGeometry args={[width*.27,1.26,depth*.28]}/>
        <meshStandardMaterial color={facadeColor} map={industrialSurface("brick")} roughness={.94}/>
      </mesh>}
    {variant===1&&<mesh position={[-width*.2,height+.26,0]} rotation={[0,0,0.12]}>
      <boxGeometry args={[width*.28,.35,depth*.68]}/>
      <meshStandardMaterial color="#687b79" roughness={.83}/>
    </mesh>}
    {/* Attached rooftop equipment: ducts, tank and chimneys on visible plinths. */}
    <mesh position={[width*.19,height+.27,-depth*.17]} material={rooftopMetal}>
      <boxGeometry args={[1.4,.36,1.16]}/>
    </mesh>
    <mesh position={[width*.19,height+.70,-depth*.17]} material={rooftopMetal}>
      <boxGeometry args={[1.08,.5,.88]}/>
    </mesh>
    {(variant===0||variant===4||variant===5)&&<>
      <mesh position={[-width*.30,height+1.0,-depth*.23]} material={pipeColor}>
        <cylinderGeometry args={[.24,.30,2.1,10]}/>
      </mesh>
      <mesh position={[-width*.30,height+2.11,-depth*.23]} material={rooftopMetal}>
        <cylinderGeometry args={[.33,.33,.13,10]}/>
      </mesh>
    </>}
    {variant%2===1&&<>
      <mesh position={[width*.24,height+.23,depth*.23]} material={rooftopMetal}>
        <boxGeometry args={[1.55,.3,1.55]}/>
      </mesh>
      <mesh position={[width*.24,height+.9,depth*.23]} material={rooftopMetal}>
        <cylinderGeometry args={[.59,.59,1.15,12]}/>
      </mesh>
    </>}
  </group>
}
