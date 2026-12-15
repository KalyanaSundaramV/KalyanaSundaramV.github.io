import {useMemo} from 'react';
import type {StructuralEngine} from './engine';

/** Optional opt-in visualization. Do not mount in shipping scene unless debug
 * is enabled: markers are a small, fixed budget and never own rigidbodies.
 */
export function StructuralDebugOverlay({engine,maxMarkers=160}:{
  engine:StructuralEngine;maxMarkers?:number;
}) {
  const nodes=useMemo(()=>[...engine.elements.values()].filter(e=>e.structural)
    .slice(0,Math.max(0,maxMarkers)),[engine,maxMarkers]);
  return <group name="m31f-structural-debug">
    {nodes.map(n=><mesh key={n.id} position={n.position} renderOrder={98}>
      <sphereGeometry args={[.11,5,4]}/>
      <meshBasicMaterial depthTest={false} transparent opacity={.7} color={
        ['falling','releasing','destroyed'].includes(n.state)?'#ff453a':
        ['unstable','overloaded'].includes(n.state)?'#ffbd45':
        n.state==='damaged'?'#f9df73':'#63cd98'}/>
    </mesh>)}
  </group>;
}
