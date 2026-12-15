import type {ElementReading,StructuralTelemetryInput,StructuralReport} from './types';
const gone=(e:ElementReading)=>['destroyed','falling','settled'].includes(e.state)||e.integrity<=0;
const pct=(n:number)=>Math.round(Math.min(100,Math.max(0,n))*10)/10;
const finiteNonnegative=(n:number)=>Number.isFinite(n)?Math.max(0,n):0;
/** Shell percentages count structural load-bearing shell members (not decorative rubble or material volume). */
export function presentStructure(input:StructuralTelemetryInput):StructuralReport {
  const shell=input.elements.filter(e=>e.structural && e.kind!=='foundation');
  const upper=shell.filter(e=>e.level>0);
  const supports=input.elements.filter(e=>e.kind==='column'||e.kind==='foundation');
  const remaining=(items:readonly ElementReading[])=>items.filter(e=>!gone(e)).length;
  const shellIntegrityPct=shell.length?pct(shell.reduce((acc,e)=>acc+(gone(e)?0:Math.min(1,Math.max(0,e.integrity))),0)*100/shell.length):null;
  const materialPct=input.materialOriginalVolume!==null&&input.materialOriginalVolume>0&&input.materialRemovedVolume!==null
    ?pct(input.materialRemovedVolume*100/input.materialOriginalVolume):null;
  const unstable=input.elements.filter(e=>['overloaded','unstable','releasing'].includes(e.state)).length;
  const ready=input.simulationReady&&shell.length>0;
  const activeDebris=finiteNonnegative(input.activeDebris);
  const falling=finiteNonnegative(input.activeFallingStructuralBodies);
  const upperRemaining=remaining(upper),shellRemaining=remaining(shell);
  const collapse=Boolean(input.collapseOccurred)||falling>0||input.elements.some(e=>e.state==='falling'||e.state==='settled');
  let phase:StructuralReport['phase']='Awaiting Simulation';
  if(ready){
    if(shellRemaining===0) phase=activeDebris>0||falling>0?'Debris Settling':'Shell Cleared';
    else if(collapse) phase='Partial Collapse';
    else if(unstable>0||input.unsupportedClusters>0) phase='Structural Instability';
    else if(upper.length>0&&upperRemaining===0) phase='Upper Floors Cleared';
    else if(shellIntegrityPct===100&&(materialPct===null||materialPct===0)) phase='Structure Intact';
    else phase='Partial Damage';
  }
  const advice:Record<StructuralReport['phase'],string>={
    'Awaiting Simulation':'Waiting for authoritative structural data.',
    'Structure Intact':'Target a load-bearing wall or column to begin.',
    'Partial Damage':'Weaken connected supports and inspect upper floors.',
    'Structural Instability':'Stand clear; unsupported sections may release.',
    'Partial Collapse':'Monitor remaining shell members before continuing.',
    'Upper Floors Cleared':'Clear remaining lower-level shell and supports.',
    'Shell Cleared':'Structural shell cleared; reset or inspect remaining debris.',
    'Debris Settling':'Allow falling debris to settle before resetting.',
  };
  return {
    ready,phase,shellIntegrityPct,shellRemaining,shellTotal:shell.length,
    upperRemaining,upperTotal:upper.length,
    criticalSupportsRemaining:remaining(supports),criticalSupportsTotal:supports.length,
    unstableSections:unstable,unsupportedClusters:Math.max(0,input.unsupportedClusters),
    activeFallingStructuralBodies:falling,activeDebris,settledDebris:Math.max(0,input.settledDebris),
    damagedMaterialPct:materialPct,collapseOccurred:collapse,
    stabilityStatus:input.stabilityStatus??null,
    overturningDirection:input.overturningDirection??null,
    activeCompoundClusters:finiteNonnegative(input.activeCompoundClusters??0),
    pendingReleases:finiteNonnegative(input.pendingReleases??0),
    nextStep:advice[phase],
  };
}
export function reportSignature(report:StructuralReport):string {
  return JSON.stringify(report);
}
