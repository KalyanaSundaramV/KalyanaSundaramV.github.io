import type {BuildingPartSpec} from '../../../lib/destruction';
import {actualStructure} from './actualStructure';
import {StructuralEngine} from './engine';
import type {ClusterReleasePlan, StructuralElement} from './types';

export interface StructuralAssessment {
  /** Full support-loss cascade, including non-structural attachments. */
  unsupportedIds:string[];
  unsupportedCount:number;
  overloadedIds:string[];
  overturningIds:string[];
  groundedCount:number;
  /** Graph edges recorded at the initial, undamaged state. */
  edgeCount:number;
  /** Coherent connected structural sections ready for compound rigid-body release. */
  clusters:ClusterReleasePlan[];
  stabilityStatus:string;
  overturningDirection:readonly [number,number]|null;
  pivot:readonly [number,number]|null;
}
/** One instance per building assembly. Avoids rebuilding the graph per strike. */
export class StructuralReliability {
  readonly engine:StructuralEngine;
  constructor(readonly parts:readonly BuildingPartSpec[], authored?: readonly StructuralElement[]) {
    this.engine=new StructuralEngine(authored ?? actualStructure(parts),24,3);
  }
  analyze(
    failed:ReadonlySet<string>,
    remainingIntegrity:ReadonlyMap<string,number>=new Map(),
    severedCutTopY:ReadonlyMap<string,number>=new Map(),
    lostConnections:readonly string[]=[],
    sectionFactors:ReadonlyMap<string,number>=new Map(),
  ):StructuralAssessment {
    this.engine.reset(false);
    for(const [id,value] of remainingIntegrity) {
      const e=this.engine.elements.get(id);
      if(e&&!failed.has(id)&&Number.isFinite(value)){
        e.integrity=Math.max(0,Math.min(1,value));
        if(e.integrity===0)e.state='destroyed';
        else if(e.integrity<1)e.state='damaged';
      }
    }
    for(const id of failed){
      const e=this.engine.elements.get(id);
      if(e){e.integrity=0;e.state='destroyed';}
    }
    for(const [id,cutTopY] of severedCutTopY) {
      if(!failed.has(id)) this.engine.severSupporterAbove(id,cutTopY);
    }
    for(const id of lostConnections)this.engine.disableOriginalConnection(id);
    for(const [id,factor] of sectionFactors)this.engine.setSectionFactor(id,factor);
    this.engine.evaluate();
    const unsupportedIds=this.engine.predictedFailures();
    const clusters=this.engine.connectedFailureClusters(unsupportedIds);
    const stability=this.engine.getStabilityResult();
    const overturningSet=new Set<string>();
    for(const c of clusters) {
      if(c.reason==='overturning') for(const id of c.memberIds) overturningSet.add(id);
    }
    return {
      unsupportedIds,
      unsupportedCount:unsupportedIds.length,
      overloadedIds:unsupportedIds.filter(id=>this.engine.elements.get(id)!.state==='overloaded'),
      overturningIds:[...overturningSet],
      groundedCount:[...this.engine.elements.values()].filter(e=>(e.kind==='foundation'||Boolean(e.grounded))&&e.integrity>0).length,
      edgeCount:[...this.engine.elements.values()].reduce((n,e)=>n+e.supports.length,0),
      clusters,
      stabilityStatus:stability?.status??'gravity-stable',
      overturningDirection:stability?.status==='overturning'?stability.toppleDirection:null,
      pivot:stability?.status==='overturning'?stability.pivot:null,
    };
  }
  reset(){this.engine.reset();}
}
