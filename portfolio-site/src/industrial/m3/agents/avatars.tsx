import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import type { ComponentType, MutableRefObject } from "react";
import { Group } from "three";
import { distanceXZ, stableUnit } from "./geometry";
import { expDamping } from "./vehicleDynamics";
import { DefaultVehicleAsset } from "./vehicleVisual";
import type { AgentSnapshot, TrafficClass, VehicleAssetProps, VehicleVisualTelemetry } from "./types";

export type SnapshotSource = MutableRefObject<Map<string, AgentSnapshot>>;
const SKIN=["#d8a77e","#ae795a","#e2bc96","#81573f","#c69066","#f0cda9"];
const HAIR=["#282328","#3d2f27","#51413a","#74513e","#201c21"];
const PANTS=["#303a49","#514d4a","#7c796c","#374b58","#574b62"];
function look(seed:number){return Math.floor(seed*10000);}
export function PedestrianAvatar({id,snapshots}:{
  id:string;snapshots:SnapshotSource;
}){
  const root=useRef<Group>(null),armL=useRef<Group>(null),armR=useRef<Group>(null);
  const legL=useRef<Group>(null),legR=useRef<Group>(null),head=useRef<Group>(null);
  const trunk=useRef<Group>(null),counter=useRef(0);
  const motion=useRef(0),idleClock=useRef(0);
  const {camera}=useThree();
  const palette=useMemo(()=>{
    const seed=look(stableUnit(id));
    return {
      skin:SKIN[seed%SKIN.length],hair:HAIR[(seed>>3)%HAIR.length],
      pants:PANTS[(seed>>6)%PANTS.length],
      jacket:seed%5===0,
      height:0.91+(seed%8)*0.026,
      headScale:0.94+(seed%5)*0.022
    };
  },[id]);
  useFrame((_,delta)=>{
    const snap=snapshots.current.get(id);
    if(!snap||!root.current)return;
    const dt=Math.min(.1,Math.max(0,delta));
    // Critical: never decimate visual POSITION, even at far-camera LOD.
    // The authoritative interpolation occurs in AgentsController.
    root.current.position.set(...snap.position);
    root.current.rotation.y=snap.heading;
    idleClock.current+=dt;
    const far=distanceXZ([camera.position.x,0,camera.position.z],snap.position)>36;
    // Low-cost distant pose rate only; still draw full original avatar.
    if(far && ++counter.current%4!==0)return;
    const moving=["walking","crossing","fleeing","returning","avoiding"]
      .includes(snap.state);
    const target=moving?Math.min(1.12,snap.speed/1.35):0;
    motion.current+=(target-motion.current)*expDamping(10,dt*(far?4:1));
    const stride=Math.sin(snap.animationPhase)*.48*motion.current;
    if(armL.current&&armR.current&&legL.current&&legR.current){
      const reaction=snap.state==="reacting"?-.64*snap.reaction:0;
      armL.current.rotation.x=-stride*.82+reaction;
      armR.current.rotation.x=stride*.82+reaction;
      legL.current.rotation.x=stride;
      legR.current.rotation.x=-stride;
    }
    if(trunk.current){
      // Keep feet at the navigation elevation; less vertical bob at stops.
      trunk.current.position.y=1.11+.018*Math.abs(Math.sin(snap.animationPhase))*motion.current+
        .004*Math.sin(idleClock.current*1.5)*(1-motion.current);
      trunk.current.rotation.z=snap.state==="fleeing"?
        -.08*Math.sin(snap.animationPhase):0;
    }
    if(head.current){
      const idle=1-motion.current;
      head.current.rotation.y=Math.sin(idleClock.current*.73+
        stableUnit(id)*8)*.17*idle+
        (snap.state==="crossing"?.08*Math.sin(snap.animationPhase*.3):0);
      head.current.rotation.x=-.12*snap.reaction;
    }
  });
  const initial=snapshots.current.get(id);
  if(!initial)return null;
  const shirt=initial.color;
  return <group ref={root} position={[initial.position[0],initial.position[1],initial.position[2]]}>
    <group scale={[palette.height,palette.height,palette.height]}>
      {/* Hip-origin pivots: visibly alternating knees and arms, no skeleton rigs. */}
      <group ref={trunk} position={[0,1.11,0]}>
        <mesh castShadow scale={[.37,.51,.22]}>
          <boxGeometry args={[1,1,1]}/><meshStandardMaterial color={shirt} roughness={.94}/>
        </mesh>
        {palette.jacket&&<mesh position={[0,-.12,.12]} scale={[.31,.22,.04]}>
          <boxGeometry args={[1,1,1]}/><meshStandardMaterial color="#c8bb9e"/>
        </mesh>}
        <group ref={armL} position={[-.25,.19,0]}>
          <mesh position={[0,-.30,0]} castShadow>
            <capsuleGeometry args={[.095,.36,3,6]}/><meshStandardMaterial color={shirt}/>
          </mesh>
          <mesh position={[0,-.57,0]}>
            <sphereGeometry args={[.083,7,5]}/><meshStandardMaterial color={palette.skin}/>
          </mesh>
        </group>
        <group ref={armR} position={[.25,.19,0]}>
          <mesh position={[0,-.30,0]} castShadow>
            <capsuleGeometry args={[.095,.36,3,6]}/><meshStandardMaterial color={shirt}/>
          </mesh>
          <mesh position={[0,-.57,0]}>
            <sphereGeometry args={[.083,7,5]}/><meshStandardMaterial color={palette.skin}/>
          </mesh>
        </group>
        <group ref={head} position={[0,.49,.015]} scale={palette.headScale}>
          <mesh castShadow>
            <sphereGeometry args={[.205,9,7]}/><meshStandardMaterial color={palette.skin}/>
          </mesh>
          <mesh position={[0,.155,-.01]} scale={[1,.55,1]}>
            <sphereGeometry args={[.21,8,6]}/><meshStandardMaterial color={palette.hair}/>
          </mesh>
          <mesh position={[-.069,.019,.187]}>
            <sphereGeometry args={[.018,5,4]}/><meshStandardMaterial color="#251f1b"/>
          </mesh>
          <mesh position={[.069,.019,.187]}>
            <sphereGeometry args={[.018,5,4]}/><meshStandardMaterial color="#251f1b"/>
          </mesh>
        </group>
      </group>
      <group ref={legL} position={[-.12,.83,0]}>
        <mesh position={[0,-.39,0]} castShadow>
          <capsuleGeometry args={[.108,.54,3,6]}/><meshStandardMaterial color={palette.pants}/>
        </mesh>
        <mesh position={[0,-.76,.10]} scale={[.22,.12,.36]}>
          <boxGeometry args={[1,1,1]}/><meshStandardMaterial color="#39373a"/>
        </mesh>
      </group>
      <group ref={legR} position={[.12,.83,0]}>
        <mesh position={[0,-.39,0]} castShadow>
          <capsuleGeometry args={[.108,.54,3,6]}/><meshStandardMaterial color={palette.pants}/>
        </mesh>
        <mesh position={[0,-.76,.10]} scale={[.22,.12,.36]}>
          <boxGeometry args={[1,1,1]}/><meshStandardMaterial color="#39373a"/>
        </mesh>
      </group>
    </group>
  </group>;
}
export { DefaultVehicleAsset };
export const DEFAULT_VEHICLE_ASSETS: Readonly<
  Record<TrafficClass,ComponentType<VehicleAssetProps>>
>={car:DefaultVehicleAsset,van:DefaultVehicleAsset,truck:DefaultVehicleAsset};

/** High-FPS pose interpolation reads from a stable mutable snapshot map.
 * No ownership of physics or camera; chassis and wheels stay anchored to Y=ground.
 */
export function VehicleAvatar({id,snapshots,assets=DEFAULT_VEHICLE_ASSETS}:{
  id:string;snapshots:SnapshotSource;
  assets?:Readonly<Record<TrafficClass,ComponentType<VehicleAssetProps>>>;
}){
  const group=useRef<Group>(null),counter=useRef(0);
  const telemetry=useRef<VehicleVisualTelemetry>({
    wheelAngle:0,steeringAngle:0,speed:0,braking:false
  });
  const {camera}=useThree();
  const initial=snapshots.current.get(id);
  const type=initial?.vehicleClass??"car";
  const Vehicle=assets[type];
  const [lod,setLod]=useState<"near"|"far">("near");
  useFrame(()=>{
    const snap=snapshots.current.get(id);
    if(!snap||!group.current)return;
    // Every render frame: no position snap, no dt-dependent render lag.
    group.current.position.set(...snap.position);
    group.current.rotation.y=snap.heading;
    telemetry.current.wheelAngle=snap.wheelAngle??0;
    telemetry.current.steeringAngle=snap.steeringAngle??0;
    telemetry.current.speed=snap.speed;
    telemetry.current.braking=Boolean(snap.braking);
    if(++counter.current%12===0){
      const dist=distanceXZ([camera.position.x,0,camera.position.z],snap.position);
      setLod(old => old === "near" ? (dist > 52 ? "far" : "near") : (dist < 42 ? "near" : "far"));
    }
  });
  if(!initial)return null;
  return <group ref={group} position={[...initial.position]}>
    <Vehicle vehicleClass={type} color={initial.color} lod={lod} telemetry={telemetry}/>
  </group>;
}
