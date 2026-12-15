import type {
  StructuralElement,FractureEvent,ReleaseRequest,StructuralSnapshot,StructuralState,
  StructuralConnectionV1,FractureStructureDeltaV1,
  StructuralDeltaQueueResult,StructuralDeltaFlushResult,ClusterReleasePlan,Vec3,
} from './types';
import {
  assessGravityStability,combinedCenterOfMass,connectedSections,
  type BearingContact,type ClusterMass,type StabilityResult,type XZ,
} from './stability';

/** UTF-16 code-unit order is fixed across JS runtimes (unlike localeCompare). */
export const compareStructuralIds=(a:string,b:string)=>a<b?-1:a>b?1:0;

/** V1 allows one directed connection per original supporter/dependent pair.
 * The length prefixes make IDs unambiguous even if part IDs contain ':'.
 */
export function structuralConnectionId(supporterId:string,dependentId:string):string {
  return `c1:${supporterId.length}:${supporterId}${dependentId.length}:${dependentId}`;
}

export function originalStructuralConnections(
  elements:readonly StructuralElement[],
):readonly StructuralConnectionV1[] {
  const output:StructuralConnectionV1[]=[];
  for(const e of elements)for(const supporterId of new Set(e.supports)) {
    output.push(Object.freeze({
      id:structuralConnectionId(supporterId,e.id),
      supporterId,dependentId:e.id,
      role:e.structural?'bearing' as const:'attachment' as const,
    }));
  }
  output.sort((a,b)=>compareStructuralIds(a.id,b.id));
  return Object.freeze(output);
}

/** Fixed 2 x 32-bit FNV-1a-style fingerprints. Non-cryptographic: the
 * graph ID is an equality guard, not a security signature.
 */
function fingerprint(source:string,seed:number):string {
  let value=seed>>>0;
  for(let i=0;i<source.length;i++) {
    value=Math.imul(value^source.charCodeAt(i),0x01000193)>>>0;
  }
  return value.toString(16).padStart(8,'0');
}
/** Original topology + authored geometry identity. Integrity, disabled edges,
 * runtime state, input array ordering, and current loads cannot change it.
 */
export function originalStructuralGraphId(
  elements:readonly StructuralElement[],
  connections:readonly StructuralConnectionV1[]=originalStructuralConnections(elements),
):string {
  const nodes=[...elements].sort((a,b)=>compareStructuralIds(a.id,b.id)).map(e=>[
    e.id,e.kind,e.structural,e.kind==='foundation'||Boolean(e.grounded),
    e.bay,e.level,e.mass,e.capacity,e.position,e.size,
  ]);
  const edges=[...connections].sort((a,b)=>compareStructuralIds(a.id,b.id)).map(e=>[
    e.id,e.supporterId,e.dependentId,e.role,
  ]);
  const canonical=JSON.stringify([1,nodes,edges]);
  return `g1:${fingerprint(canonical,0x811c9dc5)}${fingerprint(canonical,0x9e3779b9)}`;
}

const fractureMaterials=new Set([
  'brick','concrete','reinforced-concrete','steel','glass','plaster','wood','stone','tile',
]);
const finiteVec3=(value:unknown):value is [number,number,number]=>
  Array.isArray(value)&&value.length===3&&value.every(n=>typeof n==='number'&&Number.isFinite(n));
const nonNegativeInteger=(value:unknown):value is number=>
  typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const orderCompare=(a:FractureStructureDeltaV1,b:FractureStructureDeltaV1)=>
  a.simTick-b.simTick||a.sequence-b.sequence||compareStructuralIds(a.eventId,b.eventId);
const sameOrder=(a:FractureStructureDeltaV1,b:FractureStructureDeltaV1)=>
  a.simTick===b.simTick&&a.sequence===b.sequence;
const payloadSignature=(e:FractureStructureDeltaV1)=>JSON.stringify([
  e.schemaVersion,e.assemblyId,e.graphId,e.sessionEpoch,e.simTick,
  e.sequence,e.eventId,e.partId,e.source,e.contactPoint,e.contactNormal,
  e.material,e.removedVolumeDelta,e.residualIntegrity,e.revision,
  e.severedConnectionIds,
]);

/** Effective load-carrying capacity factor from residual integrity.
 * Removes the unrealistic 12% floor so heavily damaged supports shed load.
 */
function effectiveCapacityFactor(integrity:number):number {
  const clamped=Math.max(0,Math.min(1,integrity));
  if(clamped<=0.02) return 0;
  return Math.max(0.02,Math.pow(clamped,1.25));
}

function contactPolygonFor(e:StructuralElement):XZ[] {
  const shrink=Math.max(0.25,Math.sqrt(Math.max(0.04,e.integrity)));
  const hx=Math.max(0.05,e.size[0]*0.5*shrink);
  const hz=Math.max(0.05,e.size[2]*0.5*shrink);
  const cx=e.position[0], cz=e.position[2];
  return [
    [cx-hx,cz-hz],
    [cx+hx,cz-hz],
    [cx+hx,cz+hz],
    [cx-hx,cz+hz],
  ];
}

/** Fixed-step, deterministic bearing graph with storey cut-plane gravity stability
 * (`assessGravityStability`) and connected failure clusters (`connectedSections`).
 * All dependencies point downward. No hidden anchor/foundation edges.
 */
export class StructuralEngine {
  readonly elements = new Map<string,StructuralElement>();
  readonly dependents = new Map<string,Set<string>>();
  readonly pending:ReleaseRequest[] = [];
  readonly falling = new Set<string>();
  readonly settled = new Set<string>();
  readonly maxBodies:number;
  private readonly initial = new Map<string,Pick<StructuralElement,'integrity'|'state'>>();
  private readonly order:string[] = [];
  private unstableTicks = new Map<string,number>();
  private unstableReason = new Map<string,'unsupported'|'overload'|'overturning'>();
  private unstableTopple = new Map<string,{direction:XZ|null;pivot:XZ|null}>();
  private grounded = new Set<string>();
  private tickCount = 0;
  private readonly maxNewPerTick:number;
  private lastStability:StabilityResult|null=null;
  /** Immutable original edge metadata; never pruned as connections fail. */
  private readonly originalEdges=new Map<string,StructuralConnectionV1>();
  private readonly disabledEdges=new Set<string>();
  readonly graphId:string;
  readonly assemblyId:string;
  private _sessionEpoch=0;
  private readonly queuedDeltas=new Map<string,FractureStructureDeltaV1>();
  private readonly committedDeltas=new Map<string,string>();
  private readonly revisions=new Map<string,number>();
  private readonly acceptedIntegrity=new Map<string,number>();
  private lastCommitted?:FractureStructureDeltaV1;
  private lastClosedTick=-1;
  private readonly maxQueuedDeltas=4096;

  constructor(
    blueprint:readonly StructuralElement[],maxBodies=32,maxNewPerTick=3,
    options:{assemblyId?:string;sessionEpoch?:number}={},
  ) {
    this.maxBodies=Math.max(1,Math.floor(maxBodies));
    this.maxNewPerTick=Math.max(1,Math.floor(maxNewPerTick));
    for (const input of blueprint) {
      if(this.elements.has(input.id)) throw Error(`duplicate ${input.id}`);
      if(!Number.isFinite(input.capacity)||input.capacity<=0||input.mass<0) throw Error(`invalid mass/capacity ${input.id}`);
      const e={...input,supports:[...new Set(input.supports)]};
      this.elements.set(e.id,e);
      this.initial.set(e.id,{integrity:e.integrity,state:e.state});
    }
    for(const e of this.elements.values()) for(const s of e.supports) {
      if(!this.elements.has(s)) throw Error(`missing support ${s} for ${e.id}`);
      const downstream=this.dependents.get(s)??new Set<string>();
      downstream.add(e.id);this.dependents.set(s,downstream);
    }
    const visited=new Set<string>(),active=new Set<string>();
    const visit=(id:string)=>{
      if(active.has(id))throw Error(`cyclic dependency at ${id}`);
      if(visited.has(id))return;
      active.add(id);
      for(const s of this.elements.get(id)!.supports)visit(s);
      active.delete(id);visited.add(id);this.order.push(id);
    };
    for(const id of this.elements.keys())visit(id);
    const edges=originalStructuralConnections([...this.elements.values()]);
    for(const edge of edges)this.originalEdges.set(edge.id,edge);
    this.graphId=originalStructuralGraphId([...this.elements.values()],edges);
    this.assemblyId=options.assemblyId??`assembly:${this.graphId}`;
    if(!this.assemblyId.trim())throw Error('invalid assemblyId');
    if(options.sessionEpoch!==undefined&&!nonNegativeInteger(options.sessionEpoch))
      throw Error('invalid sessionEpoch');
    this._sessionEpoch=options.sessionEpoch??0;
    this.evaluate();
  }

  get sessionEpoch(){return this._sessionEpoch;}
  get originalConnections():readonly StructuralConnectionV1[] {
    return Object.freeze([...this.originalEdges.values()]);
  }
  get severedConnectionIds():readonly string[] {
    return [...this.disabledEdges].sort(compareStructuralIds);
  }
  getStabilityResult():StabilityResult|null {
    return this.lastStability;
  }
  isConnectionActive(id:string):boolean {
    return this.originalEdges.has(id)&&!this.disabledEdges.has(id);
  }
  activeSupportIds(partId:string):string[] {
    const e=this.elements.get(partId);
    if(!e)return [];
    return e.supports.filter(id=>this.isConnectionActive(structuralConnectionId(id,partId)));
  }
  private readonly sectionFactors=new Map<string,number>();
  /** Capacity correction from surviving neck cross section; mass remains based on actual integrity. */
  setSectionFactor(id:string,factor:number) {
    if(this.elements.has(id)&&Number.isFinite(factor))
      this.sectionFactors.set(id,Math.max(.05,Math.min(1,factor)));
  }
  capacityFor(e:StructuralElement):number {
    return e.capacity*effectiveCapacityFactor(e.integrity)*(this.sectionFactors.get(e.id)??1);
  }
  disableOriginalConnection(id:string):void {
    if(this.originalEdges.has(id))this.disabledEdges.add(id);
  }
  private live(e:StructuralElement) {
    return e.integrity>0 && !(['destroyed','falling','settled','releasing'] as StructuralState[]).includes(e.state);
  }
  private isGroundRoot(e:StructuralElement) {
    return e.kind==='foundation' || Boolean(e.grounded);
  }
  private plausibleSpan(e:StructuralElement,supportIds:string[]) {
    const threshold=(e.kind==='beam'||e.kind==='girder')?5.5:(e.kind==='floor'||e.kind==='roof')?6.0:9;
    if(!['beam','girder','joist','floor','roof'].includes(e.kind) ||
      Math.max(e.size[0],e.size[2])<threshold)return supportIds.length>0;
    const axis=e.size[0]>=e.size[2]?0:2;
    const low=e.position[axis]-e.size[axis]/2;
    const high=e.position[axis]+e.size[axis]/2;
    let min=Infinity,max=-Infinity;
    for(const id of supportIds){
      const s=this.elements.get(id)!;
      min=Math.min(min,Math.max(low,s.position[axis]-s.size[axis]/2));
      max=Math.max(max,Math.min(high,s.position[axis]+s.size[axis]/2));
    }
    if(!(max-min>=e.size[axis]*.40 &&
      e.position[axis]>=min-e.size[axis]*.17 &&
      e.position[axis]<=max+e.size[axis]*.17)) return false;
    if(e.size[0]>=5 && e.size[2]>=5) {
      const cross=axis===0?2:0;
      const cLow=e.position[cross]-e.size[cross]/2;
      const cHigh=e.position[cross]+e.size[cross]/2;
      let cMin=Infinity,cMax=-Infinity;
      for(const id of supportIds){
        const s=this.elements.get(id)!;
        cMin=Math.min(cMin,Math.max(cLow,s.position[cross]-s.size[cross]/2));
        cMax=Math.max(cMax,Math.min(cHigh,s.position[cross]+s.size[cross]/2));
      }
      if(!(cMax-cMin>=e.size[cross]*.24 &&
        e.position[cross]>=cMin-e.size[cross]*.20 &&
        e.position[cross]<=cMax+e.size[cross]*.20)) return false;
    }
    return true;
  }
  /** Disable bearing edges above a partial mid-height cut (without mutating lower grounded connections). */
  severSupporterAbove(supporterId:string,cutTopY:number) {
    const supporter=this.elements.get(supporterId);
    if(!supporter)return;
    if(!Number.isFinite(cutTopY)) {
      supporter.integrity=0;
      supporter.state='destroyed';
      return;
    }
    for(const depId of this.dependents.get(supporterId)??[]) {
      const dep=this.elements.get(depId);
      if(!dep)continue;
      const depMinY=dep.position[1]-dep.size[1]/2;
      if(depMinY>cutTopY+.14 || (dep.kind!=='trim' && dep.position[1]>cutTopY+.35)) {
        const edgeId=structuralConnectionId(supporterId,depId);
        if(this.originalEdges.has(edgeId)) this.disabledEdges.add(edgeId);
      }
    }
  }

  /** Evaluates storey cut-plane gravity stability using `assessGravityStability`.
   * Checks every elevated storey section (resting at or above each authored elevated
   * floor/roof cut plane) against its actual surviving bearing contacts crossing that cut plane.
   */
  private evaluateStoreyCutPlanes(
    reachable:ReadonlySet<string>,
    doomed:Map<string,'unsupported'|'overload'|'overturning'>,
    failed:Set<string>,
    toppleInfo:Map<string,{direction:XZ|null;pivot:XZ|null}>,
  ):{changed:boolean;bestStability:StabilityResult|null} {
    // Collect distinct authored elevated slab/roof bottom elevations (ignore ground slab directly on foundation).
    const cutElevations:number[]=[];
    for(const e of this.elements.values()) {
      if((e.kind==='floor'||e.kind==='roof') && e.level>=1) {
        const minY=e.position[1]-e.size[1]*0.5;
        if(!cutElevations.some(y=>Math.abs(y-minY)<0.45)) cutElevations.push(minY);
      }
    }
    cutElevations.sort((a,b)=>a-b);
    if(cutElevations.length===0) return {changed:false,bestStability:null};

    let changed=false;
    let worstStability:StabilityResult|null=null;
    const severityRank=(s:StabilityResult['status'])=>
      s==='unsupported'?4:s==='overturning'?3:s==='overloaded'?2:s==='indeterminate'?1:0;

    for(const cutY of cutElevations) {
      // Candidate upper section: all surviving reachable elements whose base rests at/above the cut plane.
      const upperIds=new Set<string>();
      const members:ClusterMass[]=[];
      for(const id of reachable) {
        if(failed.has(id)||doomed.has(id)) continue;
        const e=this.elements.get(id)!;
        if(this.isGroundRoot(e)) continue;
        const minY=e.position[1]-e.size[1]*0.5;
        if(minY>=cutY-0.35) {
          upperIds.add(id);
          const effectiveMass=e.mass*Math.max(0.15,e.integrity);
          members.push({id:e.id,mass:effectiveMass,center:e.position});
        }
      }
      if(members.length===0) continue;

      // Surviving bearing contacts crossing the cut plane from below into the upper section.
      const contactMap=new Map<string,BearingContact>();
      let totalContactCapacity=0;
      for(const id of upperIds) {
        const e=this.elements.get(id)!;
        if(!e.structural) continue;
        for(const sId of this.activeSupportIds(id)) {
          if(upperIds.has(sId) || !reachable.has(sId) || failed.has(sId) || doomed.has(sId)) continue;
          if(contactMap.has(sId)) continue;
          const s=this.elements.get(sId)!;
          if(!s.structural || s.kind==='foundation') continue;
          const cap=this.capacityFor(s);
          if(cap<=1e-6) continue;
          totalContactCapacity+=cap;
          contactMap.set(sId,{
            id:s.id,
            polygon:contactPolygonFor(s),
            capacity:cap,
          });
        }
      }
      const contacts=[...contactMap.values()].sort((a,b)=>compareStructuralIds(a.id,b.id));
      const aggregateMomentCapacity=totalContactCapacity*0.22;
      const result=assessGravityStability(members,contacts,aggregateMomentCapacity);

      if(!worstStability || severityRank(result.status)>severityRank(worstStability.status)) {
        worstStability=result;
      }

      if(result.status==='overturning'||result.status==='overloaded'||result.status==='unsupported') {
        const reason=result.status==='overturning'?'overturning':
          result.status==='overloaded'?'overload':'unsupported';
        for(const id of upperIds) {
          if(!doomed.has(id)) {
            doomed.set(id,reason);
            failed.add(id);
            if(reason==='overturning') {
              toppleInfo.set(id,{direction:result.toppleDirection,pivot:result.pivot});
            }
            changed=true;
          }
        }
      }
    }
    return {changed,bestStability:worstStability};
  }

  /** Evaluate ground reachability, redistribute full weight to surviving bearings,
   * assess storey cut-plane gravity stability, and repeat after overloads/overturning.
   * Does not advance the simulation clock.
   */
  evaluate() {
    const failed = new Set<string>([...this.elements.values()].filter(e=>!this.live(e)).map(e=>e.id));
    const doomed = new Map<string,'unsupported'|'overload'|'overturning'>();
    const toppleInfo = new Map<string,{direction:XZ|null;pivot:XZ|null}>();
    let loads = new Map<string,number>();
    let reachable=new Set<string>();
    let recordedStability:StabilityResult|null=null;
    const severityRank=(s:StabilityResult['status'])=>
      s==='unsupported'?4:s==='overturning'?3:s==='overloaded'?2:s==='indeterminate'?1:0;

    for(let iteration=0;iteration<10;iteration++) {
      reachable=new Set<string>();
      for(const id of this.order) {
        const e=this.elements.get(id)!;
        if(failed.has(id))continue;
        if(this.isGroundRoot(e))reachable.add(id);
        else {
          const carriers=this.activeSupportIds(e.id).filter(s=>reachable.has(s));
          if(this.plausibleSpan(e,carriers))reachable.add(id);
        }
      }
      loads=new Map([...this.elements].map(([id,e])=>[id,e.mass*Math.max(0.15,e.integrity)]));
      for(const id of [...this.order].reverse()) {
        if(!reachable.has(id))continue;
        const e=this.elements.get(id)!;
        const supporters=this.activeSupportIds(e.id).filter(s=>reachable.has(s));
        if(!supporters.length)continue;
        const total=supporters.reduce((sum,s)=>{
          const carrier=this.elements.get(s)!;
          return sum+Math.max(.001,this.capacityFor(carrier));
        },0);
        for(const s of supporters){
          const carrier=this.elements.get(s)!;
          const share=Math.max(.001,this.capacityFor(carrier))/total;
          loads.set(s,loads.get(s)!+loads.get(id)!*share);
        }
      }
      // Run cut-plane gravity stability on the current reachable set before axial overload
      // drops everything as generic unsupported, so directional overturning is detected accurately.
      const cut=this.evaluateStoreyCutPlanes(reachable,doomed,failed,toppleInfo);
      if(cut.bestStability && (!recordedStability || severityRank(cut.bestStability.status)>severityRank(recordedStability.status))) {
        recordedStability=cut.bestStability;
      }
      let changed=cut.changed;
      for(const id of this.order) {
        const e=this.elements.get(id)!;
        if(failed.has(id)||doomed.has(id))continue;
        if(!reachable.has(id)){
          doomed.set(id,'unsupported');failed.add(id);changed=true;
        } else if(e.kind!=='foundation' && e.structural &&
          loads.get(id)! > this.capacityFor(e)*1.02) {
          doomed.set(id,'overload');failed.add(id);changed=true;
        }
      }
      if(!changed)break;
    }

    this.grounded=reachable;
    this.lastStability=recordedStability;
    this.unstableTopple.clear();
    for(const e of this.elements.values()) {
      e.load=loads.get(e.id)??e.mass;
      if(!this.live(e))continue;
      const reason=doomed.get(e.id);
      if(reason){
        this.unstableReason.set(e.id,reason);
        const topple=toppleInfo.get(e.id);
        if(topple) this.unstableTopple.set(e.id,topple);
        e.state=(this.unstableTicks.get(e.id)??0)>=this.releaseDelay(e)
          ?'releasing':reason==='overload'?'overloaded':'unstable';
      } else {
        this.unstableTicks.delete(e.id);
        this.unstableReason.delete(e.id);
        e.state=e.integrity<1?'damaged':'intact';
      }
    }
  }

  /** Deterministic hold time; avoids simultaneous activation of entire storeys. */
  private releaseDelay(e:StructuralElement) {
    let hash=2166136261;
    for(let i=0;i<e.id.length;i++)hash=Math.imul(hash^e.id.charCodeAt(i),16777619);
    return 3+(hash>>>0)%4+(e.kind==='roof'?2:0);
  }

  /**
   * Groups currently failing/unstable elements into coherent connected sections
   * using `connectedSections` over active structural bonds, assigning non-structural
   * attachments to a single structural owner cluster so no part is duplicated.
   */
  connectedFailureClusters(candidateIds?:readonly string[]):ClusterReleasePlan[] {
    const idSet=new Set<string>(
      candidateIds ?? [...this.unstableReason.keys()].filter(id=>{
        const e=this.elements.get(id);
        return Boolean(e && this.live(e));
      }),
    );
    if(idSet.size===0) return [];

    const structuralIds=[...idSet].filter(id=>this.elements.get(id)?.structural).sort(compareStructuralIds);
    const attachmentIds=[...idSet].filter(id=>!this.elements.get(id)?.structural).sort(compareStructuralIds);

    const bonds:[string,string][]=[];
    for(const id of structuralIds) {
      for(const sup of this.activeSupportIds(id)) {
        if(idSet.has(sup) && this.elements.get(sup)?.structural) {
          bonds.push([sup,id]);
        }
      }
    }

    const rawGroups=connectedSections(structuralIds,bonds);
    const memberToGroup=new Map<string,number>();
    const groups:string[][]=rawGroups.map((g,idx)=>{
      for(const id of g) memberToGroup.set(id,idx);
      return [...g];
    });

    // Assign each non-structural attachment to one owning structural cluster (or standalone if orphaned).
    for(const attId of attachmentIds) {
      let assigned=-1;
      for(const sup of this.activeSupportIds(attId)) {
        const gIdx=memberToGroup.get(sup);
        if(gIdx!==undefined) { assigned=gIdx; break; }
      }
      if(assigned>=0) {
        groups[assigned].push(attId);
      } else {
        groups.push([attId]);
      }
    }

    return groups.map((memberIds,index)=>{
      const sortedMembers=[...memberIds].sort(compareStructuralIds);
      const massInputs:ClusterMass[]=sortedMembers.map(id=>{
        const e=this.elements.get(id)!;
        return {id,mass:Math.max(0.05,e.mass*Math.max(0.15,e.integrity)),center:e.position};
      });
      const com=combinedCenterOfMass(massInputs);
      let reason:'unsupported'|'overload'|'overturning'='unsupported';
      let toppleDirection:XZ|null=null;
      let pivot:XZ|null=null;
      for(const id of sortedMembers) {
        const r=this.unstableReason.get(id);
        if(r==='overturning') {
          reason='overturning';
          const info=this.unstableTopple.get(id);
          if(info?.direction) {
            toppleDirection=info.direction;
            pivot=info.pivot;
          }
          break;
        }
        if(r==='overload') reason='overload';
      }
      const center:Vec3=com.center?[com.center[0],com.center[1],com.center[2]]:
        [...(this.elements.get(sortedMembers[0])!.position)];
      return {
        id:`cluster-${index}-${sortedMembers[0]}`,
        memberIds:sortedMembers,
        reason,
        toppleDirection,
        pivot,
        centerOfMass:center,
        totalMass:com.mass,
      };
    });
  }

  /**
   * W01/W02 V1 ingress. Queuing NEVER mutates integrity, edges, support loads,
   * or active releases. Collect a complete simulation tick before flushing.
   */
  queueStructureDelta(event:FractureStructureDeltaV1):StructuralDeltaQueueResult {
    if(!event||typeof event!=='object'||event.schemaVersion!==1)
      return {status:'rejected',reason:'schemaVersion'};
    if(event.assemblyId!==this.assemblyId||event.graphId!==this.graphId)
      return {status:'rejected',reason:'graph-or-assembly-mismatch'};
    if(event.sessionEpoch!==this._sessionEpoch)
      return {status:'rejected',reason:'session-mismatch'};
    if(!nonNegativeInteger(event.simTick)||!nonNegativeInteger(event.sequence)||
      !nonNegativeInteger(event.revision)||event.revision===0||
      typeof event.eventId!=='string'||!event.eventId.trim()||
      typeof event.partId!=='string'||!this.elements.has(event.partId))
      return {status:'rejected',reason:'invalid-identity'};
    if(!['impact','stress','detach'].includes(event.source)||
      !fractureMaterials.has(event.material)||
      !finiteVec3(event.contactPoint)||!finiteVec3(event.contactNormal)||
      Math.abs(Math.hypot(...event.contactNormal)-1)>0.01||
      !Number.isFinite(event.removedVolumeDelta)||event.removedVolumeDelta<0||
      !Number.isFinite(event.residualIntegrity)||event.residualIntegrity<0||
      event.residualIntegrity>1||!Array.isArray(event.severedConnectionIds))
      return {status:'rejected',reason:'invalid-payload'};
    let previousId:string|undefined;
    for(const id of event.severedConnectionIds) {
      if(typeof id!=='string'||(previousId!==undefined&&compareStructuralIds(previousId,id)>=0))
        return {status:'rejected',reason:'connection-list-not-sorted-unique'};
      const original=this.originalEdges.get(id);
      if(!original)
        return {status:'rejected',reason:'unknown-connection'};
      if(original.supporterId!==event.partId&&original.dependentId!==event.partId)
        return {status:'rejected',reason:'unrelated-connection'};
      previousId=id;
    }
    const delta:FractureStructureDeltaV1={
      ...event,contactPoint:[...event.contactPoint],
      contactNormal:[...event.contactNormal],
      severedConnectionIds:[...event.severedConnectionIds],
    };
    const signature=payloadSignature(delta);
    const already=this.committedDeltas.get(delta.eventId);
    if(already!==undefined)return already===signature
      ?{status:'duplicate'}:{status:'rejected',reason:'event-id-payload-conflict'};
    const pending=this.queuedDeltas.get(delta.eventId);
    if(pending)return payloadSignature(pending)===signature
      ?{status:'duplicate'}:{status:'rejected',reason:'event-id-payload-conflict'};
    if(delta.revision<=(this.revisions.get(delta.partId)??0))
      return {status:'stale',reason:'stale-revision'};
    if(delta.simTick<=this.lastClosedTick)
      return {status:'stale',reason:'closed-tick'};
    if(this.lastCommitted&&orderCompare(delta,this.lastCommitted)<=0)
      return {status:'stale',reason:'late-order'};
    for(const queued of this.queuedDeltas.values()) {
      if(sameOrder(delta,queued))
        return {status:'rejected',reason:'duplicate-tick-sequence'};
      if(delta.partId===queued.partId&&delta.revision===queued.revision)
        return {status:'rejected',reason:'duplicate-part-revision'};
    }
    if(this.queuedDeltas.size>=this.maxQueuedDeltas)
      return {status:'rejected',reason:'queue-capacity'};
    this.queuedDeltas.set(delta.eventId,delta);
    return {status:'queued'};
  }

  flushStructureDeltas(throughTick:number):StructuralDeltaFlushResult {
    if(!nonNegativeInteger(throughTick))throw Error('invalid throughTick');
    const result:StructuralDeltaFlushResult={
      appliedEventIds:[],rejectedEventIds:[],remainingQueued:this.queuedDeltas.size,
    };
    const sorted=[...this.queuedDeltas.values()].sort(orderCompare);
    let changed=false;
    for(const delta of sorted) {
      if(delta.simTick>throughTick)break;
      const expected=(this.revisions.get(delta.partId)??0)+1;
      if(delta.revision!==expected) {
        result.blockedBy={partId:delta.partId,expectedRevision:expected,
          receivedRevision:delta.revision};
        break;
      }
      const priorIntegrity=this.acceptedIntegrity.get(delta.partId)??1;
      if(delta.residualIntegrity>priorIntegrity+1e-9) {
        this.queuedDeltas.delete(delta.eventId);
        result.rejectedEventIds.push(delta.eventId);
        result.blockedOnInvalidEventId=delta.eventId;
        break;
      }
      const e=this.elements.get(delta.partId)!;
      this.queuedDeltas.delete(delta.eventId);
      this.committedDeltas.set(delta.eventId,payloadSignature(delta));
      this.revisions.set(delta.partId,delta.revision);
      this.acceptedIntegrity.set(delta.partId,delta.residualIntegrity);
      this.lastCommitted=delta;
      const next=Math.min(e.integrity,delta.residualIntegrity);
      if(next!==e.integrity) {
        e.integrity=next;
        if(next===0)e.state='destroyed';
        else if(next<1)e.state='damaged';
        changed=true;
      }
      for(const id of delta.severedConnectionIds) {
        if(!this.disabledEdges.has(id)) {
          this.disabledEdges.add(id);
          changed=true;
        }
      }
      result.appliedEventIds.push(delta.eventId);
    }
    if(changed)this.evaluate();
    if(!result.blockedBy&&!result.blockedOnInvalidEventId)
      this.lastClosedTick=Math.max(this.lastClosedTick,throughTick);
    result.remainingQueued=this.queuedDeltas.size;
    return result;
  }

  consume(ev:FractureEvent) {
    const e=this.elements.get(ev.elementId);
    if(!e)return false;
    if(ev.type==='settled') {
      if(e.state==='falling'){
        e.state='settled';this.falling.delete(e.id);this.settled.add(e.id);
        const i=this.pending.findIndex(req=>req.ids.includes(e.id));
        if(i>=0)this.pending.splice(i,1);
        this.evaluate();
      }
      return true;
    }
    if(ev.type==='impact')return true; // fracture module owns physical damage
    if(e.state==='destroyed'||e.state==='falling'||e.state==='settled')return true;
    const remaining=ev.type==='integrity'?ev.remaining:e.integrity-ev.lostFraction;
    e.integrity=Math.min(e.integrity,Math.max(0,Math.min(1,Number.isFinite(remaining)?remaining:0)));
    if(e.integrity===0){
      e.state='destroyed';this.unstableTicks.delete(e.id);
    } else if(e.integrity<1)e.state='damaged';
    this.evaluate();return true;
  }

  /** All objects which no longer have sufficient actual bearings or gravity stability. */
  predictedFailures():string[] {
    this.evaluate();
    return this.order.filter(id=>{
      const e=this.elements.get(id)!;
      return this.unstableReason.has(id)&&this.live(e);
    });
  }

  step():ReleaseRequest[] {
    this.tickCount++;
    this.evaluate();
    for(const id of this.order) {
      const e=this.elements.get(id)!;
      if(this.unstableReason.has(id)&&this.live(e)) {
        const n=(this.unstableTicks.get(id)??0)+1;
        this.unstableTicks.set(id,n);
        if(n>=this.releaseDelay(e))e.state='releasing';
      }
    }
    const emitted:ReleaseRequest[]=[];
    for(const id of this.order) {
      if(this.falling.size>=this.maxBodies||emitted.length>=this.maxNewPerTick)break;
      const e=this.elements.get(id)!;
      if(e.state!=='releasing')continue;
      const reason=this.unstableReason.get(id)??'unsupported';
      const topple=this.unstableTopple.get(id);
      e.state='falling';this.falling.add(id);this.unstableReason.delete(id);
      const request:ReleaseRequest={
        ids:[id],origin:[...e.position],mass:e.mass,delaySteps:this.tickCount,reason,
        toppleDirection:topple?.direction??null,pivot:topple?.pivot??null,
      };
      this.pending.push(request);emitted.push(request);
    }
    if(emitted.length)this.evaluate();
    return emitted;
  }

  /** If physics cannot spawn a body this tick, keep its release pending. */
  rejectRelease(request:ReleaseRequest) {
    for(const id of request.ids) {
      const e=this.elements.get(id);
      if(e?.state==='falling') {
        e.state='unstable';this.falling.delete(id);
        this.unstableTicks.set(id,this.releaseDelay(e));
      }
    }
    const index=this.pending.indexOf(request);
    if(index>=0)this.pending.splice(index,1);
    this.evaluate();
  }

  snapshot():StructuralSnapshot {
    const unsupported=new Set([...this.unstableReason.keys()].filter(id=>{
      const e=this.elements.get(id)!;return e.state==='unstable'||e.state==='releasing'||e.state==='overloaded';
    }));
    const clusters:string[][]=[];
    while(unsupported.size) {
      const seed=unsupported.values().next().value as string;
      unsupported.delete(seed);
      const group=[seed],queue=[seed];
      while(queue.length){
        const id=queue.pop()!;
        for(const n of [
          ...this.activeSupportIds(id),
          ...[...(this.dependents.get(id)??[])].filter(d=>
            this.isConnectionActive(structuralConnectionId(id,d))),
        ])if(unsupported.delete(n)){group.push(n);queue.push(n);}
      }
      clusters.push(group);
    }
    const values=[...this.elements.values()];
    const alive=(e:StructuralElement)=>this.live(e)&&!this.unstableReason.has(e.id);
    let stabilityStatus=this.lastStability?.status??'gravity-stable';
    let overturningDirection=this.lastStability?.status==='overturning'?this.lastStability.toppleDirection:null;
    if(stabilityStatus==='gravity-stable' && this.unstableReason.size>0) {
      const reasons=[...this.unstableReason.values()];
      if(reasons.includes('overturning')) {
        stabilityStatus='overturning';
        for(const t of this.unstableTopple.values()) {
          if(t.direction) { overturningDirection=t.direction; break; }
        }
      } else if(reasons.includes('overload')) {
        stabilityStatus='overloaded';
      } else {
        stabilityStatus='unsupported';
      }
    }
    return {remainingLoadBearingElements:values.filter(e=>e.structural&&alive(e)).length,
      remainingUpperFloorSections:values.filter(e=>e.kind==='floor'&&e.level>0&&alive(e)).length,
      unsupportedClusters:clusters,activeFallingBodies:this.falling.size,
      settledStructuralBodies:values.filter(e=>e.structural&&e.state==='settled').length,
      structuralShellCompletion:values.filter(e=>e.structural).every(e=>!alive(e)&&!this.unstableReason.has(e.id)),
      states:Object.fromEntries(values.map(e=>[e.id,e.state])),
      stabilityStatus,
      overturningDirection,
      pendingReleases:this.pending.length};
  }

  reset(evaluateNow=true) {
    this.pending.length=0;this.falling.clear();this.settled.clear();
    this.unstableTicks.clear();this.unstableReason.clear();this.unstableTopple.clear();
    this.tickCount=0;
    this.disabledEdges.clear();
    this.sectionFactors.clear();
    this.queuedDeltas.clear();this.committedDeltas.clear();this.revisions.clear();
    this.acceptedIntegrity.clear();this.lastCommitted=undefined;
    this.lastClosedTick=-1;
    this.lastStability=null;
    this._sessionEpoch++;
    for(const e of this.elements.values()){
      const initial=this.initial.get(e.id)!;
      e.integrity=initial.integrity;e.state=initial.state;e.load=0;
    }
    if(evaluateNow)this.evaluate();
  }
}
