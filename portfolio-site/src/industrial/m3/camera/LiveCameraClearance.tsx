import {useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import {useRapier} from "@react-three/rapier";
import {Vector3, PerspectiveCamera, Quaternion} from "three";
import {M31_DISTRICT_DECOR} from "../city/districtDetails";
import {sweepCamera, type ClearancePoint} from "./cameraClearance";

/** Presentation-only guard. Uses the surviving Rapier geometry after demolition.
 * Fixed world geometry only: small moving rubble cannot shake the camera.
 * Zero per-frame heap allocations; includes forward near-plane safety check so
 * close-up inspection never clips surviving wall faces. */
type FixtureBox={x:number;y:number;z:number;hx:number;hy:number;hz:number};
function fixtureGrid(){
  const map=new Map<string,FixtureBox[]>();
  for(const item of [...M31_DISTRICT_DECOR.utilityPoles,...M31_DISTRICT_DECOR.signs,
     ...M31_DISTRICT_DECOR.bollards,...M31_DISTRICT_DECOR.barriers]){
    const [x,y,z]=item.position,[sx,sy,sz]=item.scale;
    const c=Math.abs(Math.cos(item.yaw??0)),s=Math.abs(Math.sin(item.yaw??0));
    const box={x,y,z,hx:(sx*c+sz*s)/2+.42,hy:sy/2+.42,hz:(sx*s+sz*c)/2+.42};
    for(let i=Math.floor((x-box.hx)/4);i<=Math.floor((x+box.hx)/4);i++)
      for(let j=Math.floor((z-box.hz)/4);j<=Math.floor((z+box.hz)/4);j++){
        const key=i+":"+j;const list=map.get(key)??[];list.push(box);map.set(key,list);
      }
  }
  return map;
}
export function LiveCameraClearance({district=true}:{district?:boolean}){
  const {world,rapier}=useRapier();
  const radius=0.38;
  const shape=useMemo(()=>new rapier.Ball(radius),[rapier]);
  const fixtures=useMemo(()=>district?fixtureGrid():new Map<string,FixtureBox[]>(),[district]);
  const rotation=useMemo(()=>new Quaternion(),[]);
  const last=useMemo(()=>new Vector3(),[]);
  const safe=useMemo(()=>new Vector3(),[]);
  const fallback=useMemo(()=>new Vector3(),[]);
  const nearProbe=useMemo(()=>new Vector3(),[]);
  const overviewOffset=useMemo(()=>new Vector3(0,36,24),[]);
  const owner=useRef<unknown>(null);
  const initialized=useRef(false);
  const warned=useRef(false);
  useFrame(({camera,gl})=>{
    // Orthographic framing is kept outside the hero by the existing controller;
    // near-plane clearance for wide orthographic views requires a different test.
    if(!(camera instanceof PerspectiveCamera)) { initialized.current=false; return; }
    const desired=camera.position;
    let checks=0;
    const blocked=(p:ClearancePoint)=>{
      if(++checks>28)return true;
      const near=fixtures.get(Math.floor(p.x/4)+":"+Math.floor(p.z/4));
      if(near?.some(b=>Math.abs(p.x-b.x)<=b.hx&&Math.abs(p.y-b.y)<=b.hy&&Math.abs(p.z-b.z)<=b.hz))return true;
      return world.intersectionWithShape(
        p,rotation,shape,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS | rapier.QueryFilterFlags.ONLY_FIXED
      )!=null;
    };
    try {
      if(owner.current!==camera){owner.current=camera;initialized.current=false;}
      if(initialized.current && last.distanceToSquared(desired)<1e-10)return;
      if(!initialized.current || blocked(last)){
        // If a scene switch/reset leaves the camera inside a wall, prefer
        // a known external overview position rather than tunnel through it.
        if(!blocked(desired)){
          last.copy(desired);initialized.current=true;
        }else{
          const focus=camera.userData.labViewTarget;
          if(!(focus instanceof Vector3))return;
          fallback.copy(desired).sub(focus);
          if(fallback.lengthSq()<1e-6)fallback.set(0,0,1);
          fallback.normalize().multiplyScalar(42).add(focus);
          if(blocked(fallback)){
            fallback.copy(focus).add(overviewOffset);
            if(blocked(fallback))return;
          }
          last.copy(fallback);initialized.current=true;
        }
      }
      // Unchanged poses need no sweep. On collision, keep the last legal
      // position; allow a tangential orbit/pan instead of getting stuck.
      if(last.distanceToSquared(desired)<1e-10)return;
      let reached=sweepCamera(last,desired,safe,blocked);
      if(!reached){
        // Sliding attempt along the horizontal axes, bounded independently.
        fallback.set(desired.x,safe.y,safe.z);
        sweepCamera(safe,fallback,safe,blocked);
        fallback.set(safe.x,desired.y,desired.z);
        sweepCamera(safe,fallback,safe,blocked);
      }
      // Near-plane forward safety probe: prevent close inspection from clipping
      // surviving wall/column faces through the perspective near plane.
      const focus=camera.userData.labViewTarget;
      if(focus instanceof Vector3){
        const distSq=focus.distanceToSquared(safe);
        if(distSq>0.49){
          nearProbe.copy(focus).sub(safe).normalize().multiplyScalar(0.22).add(safe);
          if(blocked(nearProbe)){
            fallback.copy(safe).sub(focus).normalize().multiplyScalar(0.24).add(safe);
            if(!blocked(fallback)){
              safe.copy(fallback);
              reached=false;
            }
          }
        }
      }
      last.copy(safe);
      if(!reached || safe.distanceToSquared(desired)>1e-10){
        camera.position.copy(safe);
        if(focus instanceof Vector3 && focus.distanceToSquared(safe)>1e-6)camera.lookAt(focus);
        camera.updateMatrixWorld();
      }
      gl.domElement.dataset.cameraClearance=reached?"clear":"limited";
    }catch(error){
      if(!warned.current){
        warned.current=true;
        console.warn("Camera clearance query unavailable; preserving camera controls.",error);
      }
    }
  },-0.5);
  return null;
}
