import type {StructuralSnapshot} from "./contracts";
export type DemolitionState = "Awaiting Simulation"|"Partially Damaged"|"Structurally Unstable"|"Partial Collapse"|"Upper Floors Cleared"|"Shell Cleared"|"Debris Settling";
export function demolitionState(s:StructuralSnapshot):DemolitionState {
 if(!s.simulationReady)return "Awaiting Simulation";
 if(s.shellIntact===0 && s.fallingDebris>0)return "Debris Settling";
 if(s.shellIntact===0)return "Shell Cleared";
 if(s.upperTotal>0 && s.upperRemaining===0)return "Upper Floors Cleared";
 if(s.collapseOccurred)return "Partial Collapse";
 if(s.unstableClusters+s.unsupportedClusters>0)return "Structurally Unstable";
 return "Partially Damaged";
}
export function nextStep(s:StructuralSnapshot):string {
 if(!s.simulationReady)return "Waiting for structural simulation";
 if(s.fallingDebris>0)return "Stand clear while debris settles";
 if(s.shellIntact===0)return "Structural shell cleared; inspect remaining rubble";
 if(s.supportsRemaining>0)return "Inspect and target critical load-bearing supports";
 if(s.upperRemaining>0)return "Clear remaining upper-floor structural parts";
 return "Inspect remaining structural shell parts";
}
export function percent(intact:number,total:number){return total>0?Math.max(0,Math.min(100,Math.round(100*intact/total))):0}
