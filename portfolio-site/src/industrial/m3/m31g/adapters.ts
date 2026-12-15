import type {ElementReading,StructuralTelemetryInput} from './types';
export interface StructuralReadSource {
  elements:ReadonlyMap<string,ElementReading>;
  snapshot():{
    unsupportedClusters:readonly (readonly string[])[];
    activeFallingBodies:number;
    stabilityStatus?:string|null;
    overturningDirection?:readonly [number,number]|null;
    activeCompoundClusters?:number;
    pendingReleases?:number;
  };
}
export interface MaterialReadSource {
  getLedger():{originalVolume:number;removedVolume:number};
  debrisPool:{
    snapshot():{active:readonly unknown[];passive:readonly unknown[]};
    readonly activeBodyCount?:number;
    readonly visibleInstanceCount?:number;
  };
}
/** Adapts physics/fracture-owned objects without estimates from the legacy damage HUD. */
export function readAuthoritativeStructure(
  engine:StructuralReadSource, fracture:MaterialReadSource,collapseOccurred:boolean,
):StructuralTelemetryInput {
  const ledger=fracture.getLedger();
  const pool=fracture.debrisPool;
  const measuredActive=pool.activeBodyCount;
  const measuredVisible=pool.visibleInstanceCount;
  const debris=typeof measuredActive==='number' && typeof measuredVisible==='number'
    ? {active:measuredActive,passive:Math.max(0,measuredVisible-measuredActive)}
    : (()=>{const snapshot=pool.snapshot();return {active:snapshot.active.length,passive:snapshot.passive.length};})();
  const structure=engine.snapshot();
  return {
    simulationReady:true,elements:[...engine.elements.values()],
    unsupportedClusters:structure.unsupportedClusters.length,
    activeFallingStructuralBodies:structure.activeFallingBodies,
    activeDebris:debris.active,settledDebris:debris.passive,
    materialOriginalVolume:ledger.originalVolume>0?ledger.originalVolume:null,
    materialRemovedVolume:ledger.originalVolume>0?ledger.removedVolume:null,
    collapseOccurred,
    stabilityStatus:structure.stabilityStatus??null,
    overturningDirection:structure.overturningDirection??null,
    activeCompoundClusters:structure.activeCompoundClusters??0,
    pendingReleases:structure.pendingReleases??0,
  };
}
