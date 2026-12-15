import { useMemo } from 'react';
import type { BuildingPartSpec } from '../../../lib/destruction';
import { BatchBoxes } from './BatchBoxes';
import { type MachiyaQuality } from './config';
import { heroOwnedAccents, type AccentMaterial } from './heroDetails';
import { MACHIYA_MATERIALS as mat } from './materials';

const groups: AccentMaterial[]=['timber','wood','roofEdge','roof','red','paper','lantern'];
export function MachiyaHeroAccents({parts,fractures,revisions,quality}: {
  parts:readonly BuildingPartSpec[]; fractures:Readonly<Record<string,unknown>>;
  revisions:Readonly<Record<string,number>>; quality:MachiyaQuality;
}) {
  const batches=useMemo(()=>{
    const accents=heroOwnedAccents(parts,fractures,revisions,quality);
    return groups.map(material=>({material,instances:accents.filter(a=>a.material===material)}));
  },[parts,fractures,revisions,quality]);
  return <group>{batches.map(b=><BatchBoxes key={b.material} instances={b.instances} material={mat[b.material]}/>)}</group>;
}
