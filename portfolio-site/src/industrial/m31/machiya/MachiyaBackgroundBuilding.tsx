import { useMemo } from 'react';
import type { EnvironmentProp } from '../../../lib/destruction';
import { BatchBoxes } from './BatchBoxes';
import { MACHIYA_MATERIALS as mat, machiyaWallMaterial, machiyaBox } from './materials';
import { safeMachiyaBuildingHeight } from './geometry';
import { backgroundBatches, type BackgroundFinish } from './backgroundDetails';
const finishes:BackgroundFinish[]=['timber','wood','paper','roof','roofEdge','red','lantern','plaster'];
/** Only village scenery. Background structures remain non-destructible as in V14. */
export function MachiyaBackgroundBuilding({prop}:{prop:EnvironmentProp}) {
  const [w,,d]=prop.scale, h=safeMachiyaBuildingHeight(prop);
  const variant=Number(prop.id.match(/\d+$/)?.[0]??0);
  const batches=useMemo(()=>backgroundBatches(w,h,d,variant),[w,h,d,variant]);
  return <group>
    <mesh geometry={machiyaBox} material={machiyaWallMaterial(prop.color)} position={[0,h/2,0]}
      scale={[w,h,d]} castShadow receiveShadow dispose={null}/>
    <mesh geometry={machiyaBox} material={mat.cobble} position={[0,.10,0]}
      scale={[w*1.015,.20,d*1.015]} dispose={null}/>
    {finishes.map(m=><BatchBoxes key={m} instances={batches[m]} material={mat[m]} shadows={m==='roof'}/>) }
  </group>;
}
