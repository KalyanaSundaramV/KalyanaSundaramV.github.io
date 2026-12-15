import { organicAgents } from "./organicAdapter";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject, ComponentType } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AgentsController } from "./controller";
import { adaptLegacyIndustrialWorld } from "./legacyAdapter";
import type { LegacyProp, LegacySurface } from "./legacyAdapter";
import type { AgentSnapshot, GraphicsBudget, Obstacle, Point, TrafficClass, VehicleAssetProps } from "./types";
import { CalloutOverlay } from "./CalloutOverlay";
import { DEFAULT_VEHICLE_ASSETS, VehicleAvatar } from "./avatars";
import { InstancedPedestrians, InstancedVehicles } from "./InstancedAgents";

export interface DebrisCircle {id:string;x:number;z:number;radius:number}
export interface AgentsLayerProps {
  organic?: boolean;
  surfaces: readonly LegacySurface[];
  props: readonly LegacyProp[];
  heroFootprint?: {minX:number;maxX:number;minZ:number;maxZ:number};
  /** Pass timeScale=0 on pause to freeze traffic and pedestrian animation. */
  playbackRate?: number;
  /** Optional host reset counter; avoids remounting the whole scene. */
  resetToken?: number;
  /** Incrementing demolition pulse from V4_M2_10, not a bool damage flag. */
  impactToken?: number;
  impactPoint?: Point;
  debrisHazards?: MutableRefObject<Map<string,DebrisCircle>>;
  quality?: GraphicsBudget;
  onReady?: (controller: AgentsController|null)=>void;
  vehicleAssets?: Readonly<Record<TrafficClass,ComponentType<VehicleAssetProps>>>;
}
/** Client-only R3F mount; entirely separate from Rapier / building physics. */
export function AgentsLayer({
  organic=true,surfaces,props,heroFootprint,playbackRate=1,resetToken=0,impactToken=0,
  impactPoint=[0,0,0],debrisHazards,quality="medium",onReady,
  vehicleAssets=DEFAULT_VEHICLE_ASSETS
}: AgentsLayerProps){
  const built=useMemo(()=>organic ? organicAgents() : adaptLegacyIndustrialWorld({surfaces,props,heroFootprint}),
    [organic,surfaces,props,heroFootprint]);
  const controller=useMemo(()=>new AgentsController(built.graph,built.agents,quality),
    [built]);
  const [visible,setVisible]=useState<readonly AgentSnapshot[]>(()=>controller.getSnapshots());
  const snapshots=useRef(new Map<string,AgentSnapshot>());
  const {camera,gl}=useThree();
  useEffect(()=>{const handle=(e:Event)=>{const d=(e as CustomEvent).detail;controller.dispatch(d);};gl.domElement.addEventListener('m3-simulation-event',handle);return ()=>gl.domElement.removeEventListener('m3-simulation-event',handle);},[controller,gl]);
  // Stable actor IDs and snapshot map; quality changes never reset traffic.
  if(snapshots.current.size===0){
    snapshots.current=new Map(visible.map(a=>[a.id,a]));
  }
  useEffect(()=>{
    controller.setQuality(quality);
    const next=controller.getSnapshots();
    snapshots.current=new Map(next.map(a=>[a.id,a]));
    setVisible(next);
  },[controller,quality]);
  useEffect(()=>{
    controller.reset();
    const next=controller.getSnapshots();
    snapshots.current=new Map(next.map(a=>[a.id,a]));
    setVisible(next);
  },[controller,resetToken]);
  useEffect(()=>{
    onReady?.(controller);
    return ()=>{onReady?.(null);controller.dispose();};
  },[controller,onReady]);
  useEffect(()=>{
    if(!organic && impactToken>0)controller.dispatch({
      type:"impact",id:`m2-pulse-${impactToken}`,position:impactPoint,radius:17,severity:.9
    });
    // impactPoint changes as the user targets other geometry; react only to pulses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[controller,impactToken]);
  const hazardCounter=useRef(0);
  useFrame((_,delta)=>{
    if(playbackRate<=0)return;
    if(debrisHazards && ++hazardCounter.current%4===0){
      const boxes:Obstacle[]=[...debrisHazards.current.values()].map(h=>({
        id:h.id,kind:"debris",minX:h.x-h.radius,maxX:h.x+h.radius,
        minZ:h.z-h.radius,maxZ:h.z+h.radius
      }));
      controller.setHazards(boxes);
    }
    controller.tick(delta*playbackRate,[camera.position.x,camera.position.y,camera.position.z]);
    for(const a of controller.getRenderSnapshots())snapshots.current.set(a.id,a);
  });
  const pedestrians=useMemo(()=>visible.filter(s=>s.kind==="pedestrian"),[visible]);
  const vehicles=useMemo(()=>visible.filter(s=>s.kind!=="pedestrian"),[visible]);
  const useCustomVehicles=vehicleAssets!==DEFAULT_VEHICLE_ASSETS;
  return <group name="m3e-agents">
    <InstancedPedestrians pedestrians={pedestrians} snapshots={snapshots}/>
    {useCustomVehicles
      ? vehicles.map(s=><VehicleAvatar key={s.id} id={s.id} snapshots={snapshots} assets={vehicleAssets}/>)
      : <InstancedVehicles vehicles={vehicles} snapshots={snapshots}/>}
    <CalloutOverlay controller={controller}/>
  </group>;
}
