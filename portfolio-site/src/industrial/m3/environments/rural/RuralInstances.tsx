import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Color, InstancedMesh, Object3D } from 'three';
import { architecturalTexture, type ArchitecturalTextureKind } from '../../assets/architecturalTextures';
import type { RuralInstance } from './instanceTypes';
export type { RuralInstance } from './instanceTypes';
const ruralDummy = new Object3D();
const ruralColor = new Color();
/** Owned instance geometry/material are declarative R3F resources with shared cached
 * procedural architectural textures for crisp material continuity at every distance.
 * High-water capacity prevents remounting geometry/material as hero trim shrinks on damage. */
export function RuralInstances({items, shape='box', shadows=false, textureKind}: {
  items: readonly RuralInstance[];
  shape?: 'box'|'cylinder'|'sphere'|'cone';
  shadows?: boolean;
  textureKind?: ArchitecturalTextureKind;
}) {
  const ref=useRef<InstancedMesh>(null);
  const [capacity,setCapacity]=useState(items.length);
  const activeCapacity=items.length>capacity?items.length:capacity;
  if(items.length>capacity)setCapacity(items.length);
  const resolvedKind: ArchitecturalTextureKind =
    textureKind ?? (shape === 'sphere' || shape === 'cone' ? 'foliageCanopy' : 'ruralTimberPlank');
  const map = useMemo(() => architecturalTexture(resolvedKind), [resolvedKind]);

  useLayoutEffect(()=>{
    const mesh=ref.current;
    if(!mesh)return;
    mesh.count=items.length;
    mesh.visible=items.length>0;
    if(!items.length)return;
    for(let i=0;i<items.length;i++){
      const item=items[i];
      ruralDummy.position.set(...item.position); ruralDummy.scale.set(...item.scale);
      ruralDummy.rotation.set(...(item.rotation??[0,0,0])); ruralDummy.updateMatrix();
      mesh.setMatrixAt(i,ruralDummy.matrix); mesh.setColorAt(i,ruralColor.set(item.color));
    }
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingBox(); mesh.computeBoundingSphere();
  },[items,activeCapacity]);
  if(!activeCapacity)return null;
  return <instancedMesh key={`${shape}:${activeCapacity}`} ref={ref} args={[undefined,undefined,activeCapacity]}
    castShadow={shadows} receiveShadow={shadows} raycast={()=>{}}>
    {shape==='box'?<boxGeometry args={[1,1,1]}/>:shape==='cylinder'?<cylinderGeometry args={[.5,.5,1,10]}/>:
      shape==='cone'?<coneGeometry args={[.5,1,10]}/>:<icosahedronGeometry args={[.5,1]}/>}
    <meshStandardMaterial color="#ffffff" map={map ?? undefined} roughness={.92}/>
  </instancedMesh>;
}
