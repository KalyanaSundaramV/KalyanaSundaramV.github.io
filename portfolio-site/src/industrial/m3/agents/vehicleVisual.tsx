import {useFrame} from "@react-three/fiber";
import {useMemo,useRef} from "react";
import {Group,Mesh,MeshStandardMaterial} from "three";
import {useOptionalM3GLB} from "../assets/loaders";
import {VEHICLE_CATALOG} from "../assets/vehicleCatalog";
import {dimensionsFor} from "./vehicleDynamics";
import type {TrafficClass,VehicleAssetProps,VehicleVisualTelemetry} from "./types";

const defaultTelemetry:VehicleVisualTelemetry={
  wheelAngle:0,steeringAngle:0,speed:0,braking:false
};
function Wheel({radius,near}:{radius:number;near:boolean}){
  return <group>
    <mesh rotation={[0,0,Math.PI/2]} castShadow={near}>
      <cylinderGeometry args={[radius,radius,.16,near?14:8]}/>
      <meshStandardMaterial color="#1e2428" roughness={.96}/>
    </mesh>
    {near&&<mesh rotation={[0,0,Math.PI/2]}>
      <cylinderGeometry args={[radius*.57,radius*.57,.171,10]}/>
      <meshStandardMaterial color="#a5b0b7" metalness={.55} roughness={.46}/>
    </mesh>}
  </group>;
}
/** Reuses the integrated, locally licensed M3-G GLB shells (wheels excluded),
 * with an all-local correctly dimensioned procedural fallback.
 * GLBs are authored +X forward; M3-E paths are +Z forward.
 */
function VehicleShell({vehicleClass,color,lod}:Pick<VehicleAssetProps,"vehicleClass"|"color"|"lod">){
  const path=VEHICLE_CATALOG[vehicleClass]?.path??null;
  const model=useOptionalM3GLB(lod==="near"?path:null);
  const clone=useMemo(()=>{
    if(!model)return null;
    const copy=model.clone(true);
    copy.traverse(object=>{
      if(!(object instanceof Mesh))return;
      if (object.geometry && !object.geometry.attributes.normal) {
        object.geometry.computeVertexNormals();
      }
      if(!Array.isArray(object.material)&&object.material.name==="m3g-painted-panels"){
        object.material=new MeshStandardMaterial({color,metalness:.25,roughness:.56});
      }
      object.castShadow=lod==="near";
    });
    return copy;
  },[model,color,lod]);
  const d=dimensionsFor(vehicleClass);
  const cabLength=vehicleClass==="truck"?d.length*.28:
    vehicleClass==="van"?d.length*.68:d.length*.51;
  const cabinZ=vehicleClass==="truck"?d.length*.27:-.06;
  return clone?<group rotation={[0,-Math.PI/2,0]}>
    <primitive object={clone}/>
  </group>:<group>
    <mesh castShadow={lod==="near"} position={[0,d.height*.31,0]}>
      <boxGeometry args={[d.width*.96,d.height*.36,d.length]}/>
      <meshStandardMaterial color={color} roughness={.6} metalness={.18}/>
    </mesh>
    {vehicleClass==="truck"&&<mesh castShadow={lod==="near"}
      position={[0,d.height*.60,-d.length*.21]}>
      <boxGeometry args={[d.width*.95,d.height*.63,d.length*.57]}/>
      <meshStandardMaterial color={color} roughness={.68}/>
    </mesh>}
    <mesh castShadow={lod==="near"}
      position={[0,d.height*.63,cabinZ]}>
      <boxGeometry args={[d.width*.82,d.height*.55,cabLength]}/>
      <meshStandardMaterial color={color} roughness={.56} metalness={.12}/>
    </mesh>
    <mesh position={[0,d.height*.77,cabinZ+cabLength*.04]}>
      <boxGeometry args={[d.width*.83,d.height*.22,cabLength*.81]}/>
      <meshStandardMaterial color="#41606b" metalness={.27} roughness={.35}/>
    </mesh>
  </group>;
}
export function DefaultVehicleAsset({vehicleClass,color,lod,telemetry}:VehicleAssetProps){
  const d=dimensionsFor(vehicleClass);
  const wheels=useRef<(Group|null)[]>([]);
  const steers=useRef<(Group|null)[]>([]);
  const braking=useRef<Group>(null);
  useFrame(()=>{
    const values=telemetry?.current??defaultTelemetry;
    for(const wheel of wheels.current)if(wheel)wheel.rotation.x=values.wheelAngle;
    for(const axle of steers.current)if(axle)axle.rotation.y=values.steeringAngle;
    if(braking.current)braking.current.visible=values.braking;
  });
  return <group name={`m31-${vehicleClass}`} >
    <VehicleShell vehicleClass={vehicleClass} color={color} lod={lod}/>
    {([-1,1] as const).flatMap(side=>
      ([false,true] as const).map(front=>{
        const idx=(side+1)+(front?1:0);
        return <group key={`${side}-${front}`}
          position={[side*d.track/2,d.wheelRadius,
            front?d.frontAxle:d.rearAxle]}>
          <group ref={front?(node)=>{steers.current[idx]=node;}:undefined}>
            <group ref={(node)=>{wheels.current[idx]=node;}}>
              <Wheel radius={d.wheelRadius} near={lod==="near"}/>
            </group>
          </group>
        </group>;
      })
    )}
    {([-1,1] as const).map(side=><group key={side}>
      <mesh position={[side*d.width*.36,d.height*.41,d.length*.502]}>
        <boxGeometry args={[.21,.14,.05]}/>
        <meshStandardMaterial color="#fff5cd" emissive="#b9a782" emissiveIntensity={.25}/>
      </mesh>
      <mesh position={[side*d.width*.36,d.height*.41,-d.length*.502]}>
        <boxGeometry args={[.23,.14,.055]}/>
        <meshStandardMaterial color="#a83f32" emissive="#6f2119" emissiveIntensity={.17}/>
      </mesh>
    </group>)}
    <group ref={braking} visible={false}>
      {([-1,1] as const).map(side=><mesh key={side}
        position={[side*d.width*.36,d.height*.41,-d.length*.535]}>
        <boxGeometry args={[.22,.13,.035]}/>
        <meshBasicMaterial color="#ff4b37" toneMapped={false}/>
      </mesh>)}
    </group>
  </group>;
}
