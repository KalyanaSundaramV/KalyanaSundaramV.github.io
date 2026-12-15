import React,{useEffect,useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import {Mesh,MeshBasicMaterial,SphereGeometry,Group} from "three";
import type {ShakeRequest} from "./contracts";
import {FeedbackBus} from "./contracts";
import {EffectPool,EFFECT_BUDGETS} from "./effects";
import type {GraphicsQuality} from "../../../components/lab/IndustrialGraphicsStudio";
import {IndustrialDust} from "./IndustrialDust";
import {ImpactAudio} from "./audio";

/** Isolated renderer: subscribe to simulation events, no physics or camera mutations. */
export function EffectRenderer({bus,quality="medium",onShake,muted=false,industrial=false,playbackRate=1}:{bus:FeedbackBus;quality?:GraphicsQuality;muted?:boolean;industrial?:boolean;playbackRate?:number;onShake?:(request:ShakeRequest)=>void}){
 const pool=useMemo(()=>new EffectPool(EFFECT_BUDGETS[quality]),[quality]);
 const audio=useMemo(()=>new ImpactAudio(),[]);
 audio.enabled=!muted;
 audio.paused=playbackRate<=0;
 const group=useRef<Group>(null);
 const hasVisibleParticles=useRef(false);
 const geometry=useMemo(()=>new SphereGeometry(1,5,4),[]);
 const materials=useMemo(()=>({
  dust:new MeshBasicMaterial({color:"#9b8774",transparent:true,depthWrite:false}),
  spark:new MeshBasicMaterial({color:"#ffbc65",transparent:true,depthWrite:false}),
  flash:new MeshBasicMaterial({color:"#d98e53",transparent:true,depthWrite:false}),
  flame:new MeshBasicMaterial({color:"#bc5c28",transparent:true,depthWrite:false}),
  trail:new MeshBasicMaterial({color:"#857d70",transparent:true,depthWrite:false}),
  crack:new MeshBasicMaterial({color:"#e5ad72",transparent:true,depthWrite:false}),
  stress:new MeshBasicMaterial({color:"#e9a04c",transparent:true,depthWrite:false})
 }),[]);
 useEffect(()=>{const resume=()=>{void audio.resume().catch(()=>{});};window.addEventListener('pointerdown',resume);return ()=>window.removeEventListener('pointerdown',resume);},[audio]);
 useEffect(()=>bus.subscribe(event=>{
  if(!industrial || event.type==="reset" || event.type==="stress" ||
     (event.type==="fracture" && event.material==="metal")) pool.accept(event,performance.now(),onShake);
  if(event.type==="impact"){
    if(event.tool==="dynamite") audio.playBlast(event.strength);
    else audio.play(event.material,event.strength);
  } else if(event.type==="fracture"){
    audio.play(event.material,event.strength);
  } else if(event.type==="collapse"){
    audio.playCollapse(event.strength);
  }
 }),[bus,pool,onShake,audio,industrial]);
 useEffect(()=>()=>{geometry.dispose();Object.values(materials).forEach(m=>m.dispose());audio.dispose()},[geometry,materials,audio]);
 useFrame(()=>{
  if(playbackRate<=0)return;
  const g=group.current;if(!g)return;
  if(!pool.particles.length && !hasVisibleParticles.current)return;
  const now=performance.now();
  pool.update(now);
  while(g.children.length<pool.particles.length){const mesh=new Mesh(geometry,materials.dust);mesh.raycast=()=>{};g.add(mesh)}
  let anyVisible=false;
  for(let i=0;i<g.children.length;i++){
   const mesh=g.children[i] as Mesh;const particle=pool.particles[i];
   mesh.visible=!!particle&&!(industrial&&(particle.kind==="dust"||particle.kind==="trail"));
   if(!mesh.visible||!particle)continue;
   anyVisible=true;
   mesh.material=materials[particle.kind];mesh.position.set(...particle.position);
   const age=(now-particle.born)/particle.lifetime;
   const scale=Math.max(.01,(particle.kind==="dust"?.24:.09)*particle.strength*(1+age*2));
   mesh.scale.setScalar(scale);
  }
  hasVisibleParticles.current=anyVisible;
 });
 return <>{industrial&&<IndustrialDust bus={bus} quality={quality} playbackRate={playbackRate}/>}<group ref={group}/></>;
}
