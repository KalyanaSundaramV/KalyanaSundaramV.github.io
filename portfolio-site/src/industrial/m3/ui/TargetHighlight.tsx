import React from "react";
import {BoxHelper,Color,Object3D} from "three";
import {useEffect} from "react";
import {useThree} from "@react-three/fiber";
/** Pass the actual intact hit object, not its floor parent or a detached rubble group. */
export function TargetHighlight({target,debug=false}:{target:Object3D|null;debug?:boolean}){
 const scene=useThree(s=>s.scene);
 useEffect(()=>{
  if(!target || target.userData.detached===true || target.userData.intact===false)return;
  const helper=new BoxHelper(target,new Color(debug?"#00d8ff":"#ffb25b"));
  helper.raycast=()=>{};scene.add(helper);
  return ()=>{scene.remove(helper);helper.geometry.dispose();(helper.material as {dispose:()=>void}).dispose()};
 },[scene,target,debug]);
 return null;
}
