import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {useFrame,useThree} from '@react-three/fiber';
import {useRapier} from '@react-three/rapier';
import type {BuildingPartSpec} from '@/lib/destruction';
import {localToWorld,vecLocal} from './fracture/math';
import {getPartBounds,partsTouch,analyzeStructuralSupport} from '@/lib/structuralSupport';
import {StructuralEngine} from './structure/engine';
import {actualStructure} from './structure/actualStructure';
import type {LocalFractureSystem} from './fracture';
import {FeedbackBus,type Material} from './feedback/contracts';
import {dustPaletteForMaterial,toDustFeedbackMaterial} from './feedback/dustDialogue';
import {EffectRenderer} from './feedback/EffectRenderer';
import {M31Overlay} from './m31g/M31Overlay';
import {TelemetryProbe} from './m31g/TelemetryProbe';
import {readAuthoritativeStructure} from './m31g/adapters';
import {presentStructure,reportSignature} from './m31g/status';
import {fractureConfirmation,transitionConfirmation} from './m31g/actions';
import type {ActionConfirmation,FrameMetrics,StructuralReport} from './m31g/types';
import {sendCameraEffect} from './camera/events';

import type {EfficiencyTier,QualityDecision} from './m31g/qualityGovernor';

export {actualStructure} from './structure/actualStructure';
export function applyLegacyReadings(engine:StructuralEngine,failedIds:readonly string[],unsupported:ReadonlySet<string>) {
  for(const e of engine.elements.values())e.state=failedIds.includes(e.id)?'destroyed':unsupported.has(e.id)?'unstable':e.integrity<1?'damaged':'intact';
}
function toFeedbackMaterial(material:string):Material {
  if(material==='steel'||material==='metal')return 'metal';
  if(material==='wood')return 'wood';
  if(material==='glass')return 'glass';
  if(material==='concrete'||material==='stone'||material==='plaster')return 'concrete';
  return 'brick';
}
export function LiveIntegration({parts,system,onRelease,onRevision,playbackRate,quality,muted=false,failedIds,structuralEngine,activeCompoundClusters=0,getPendingScheduledReleases,maxEfficiencyTier=0,onEfficiencyTierChange,suppressRevisionRef}:{
  parts:readonly BuildingPartSpec[];system:LocalFractureSystem;onRelease:(ids:string[])=>void;
  onRevision:(id:string,revision:number)=>void;playbackRate:number;quality:'low'|'medium'|'high';muted?:boolean;failedIds:readonly string[];structuralEngine?:StructuralEngine;
  activeCompoundClusters?:number;
  getPendingScheduledReleases?:()=>number;
  maxEfficiencyTier?:EfficiencyTier;
  onEfficiencyTierChange?:(tier:EfficiencyTier,reason:QualityDecision['reason'])=>void;
  suppressRevisionRef?:{current:boolean};
}) {
  void onRelease; // legacy API retained; destruction graph exclusively drives releases
  const engine=useMemo(()=>structuralEngine ?? new StructuralEngine(actualStructure(parts),12),[parts,structuralEngine]);
  const legacyUnsupported=useMemo(()=>structuralEngine ? null : new Set(analyzeStructuralSupport([...parts],new Set(failedIds)).map(p=>p.id)),[parts,failedIds,structuralEngine]);
  const syncLegacy=()=>{if(legacyUnsupported)applyLegacyReadings(engine,failedIds,legacyUnsupported);};
  const bus=useMemo(()=>new FeedbackBus(),[]); const {gl}=useThree();
  const {world}=useRapier();
  const partMap=useMemo(()=>new Map(parts.map(p=>[p.id,p])),[parts]);
  useEffect(()=>{
    if(!system.config.gravityFirst)return;
    let lastGround=-Infinity;
    const onGroundDust=(e:Event)=>{
      const detail=(e as CustomEvent<{position:[number,number,number];strength:number;material?:string;volume?:number}>).detail;
      if(!detail||!Array.isArray(detail.position)||detail.position.length!==3||
         !detail.position.every(Number.isFinite)||!Number.isFinite(detail.strength))return;
      const now=performance.now();if(now-lastGround<95)return;lastGround=now;
      const mat=toDustFeedbackMaterial(detail.material??'concrete');
      if(!mat)return;
      const palette=dustPaletteForMaterial(detail.material??'concrete');
      bus.emit({
        type:'dust',
        id:'ground-impact',
        position:detail.position,
        material:mat,
        strength:Math.min(.85,Math.max(0,detail.strength*palette.strengthScale)),
        source:'ground',
        volume:detail.volume,
      });
    };
    const onToolImpact=(e:Event)=>{
      const detail=(e as CustomEvent<{position:[number,number,number];material?:string;strength?:number;tool?:string}>).detail;
      if(!detail||!Array.isArray(detail.position)||detail.position.length!==3||
         !detail.position.every(Number.isFinite))return;
      bus.emit({
        type:'impact',
        id:`tool-${detail.tool??'strike'}`,
        position:detail.position,
        material:toFeedbackMaterial(detail.material??'concrete'),
        strength:Math.min(1,Math.max(0.15,detail.strength??0.65)),
        tool:detail.tool,
      });
    };
    gl.domElement.addEventListener('m3-ground-dust',onGroundDust);
    gl.domElement.addEventListener('m3-tool-impact',onToolImpact);
    return ()=>{
      gl.domElement.removeEventListener('m3-ground-dust',onGroundDust);
      gl.domElement.removeEventListener('m3-tool-impact',onToolImpact);
    };
  },[gl,bus,system]);
  const compoundCountRef=useRef(activeCompoundClusters);
  compoundCountRef.current=activeCompoundClusters;
  const pendingRef=useRef(getPendingScheduledReleases);
  pendingRef.current=getPendingScheduledReleases;
  const lastDetachFeedback=useRef(-Infinity);
  const lastCollapseBus=useRef(-Infinity);
  const readReport=useCallback((hasCollapsed:boolean)=>{
    const raw=readAuthoritativeStructure(engine,system,hasCollapsed);
    return presentStructure({
      ...raw,
      activeCompoundClusters:Math.max(raw.activeCompoundClusters??0,compoundCountRef.current),
      pendingReleases:Math.max(raw.pendingReleases??0,pendingRef.current?.()??0),
    });
  },[engine,system]);
  const [report,setReport]=useState<StructuralReport>(()=>readReport(false));
  const lastReport=useRef(report);
  const [metrics,setMetrics]=useState<FrameMetrics|null>(null);
  const [action,setAction]=useState<ActionConfirmation|null>(null);
  const [telemetryReset,setTelemetryReset]=useState(0);
  const onMetrics=useCallback((next:FrameMetrics)=>setMetrics(next),[]);
  const overlay=useRef<Root|null>(null);
  useEffect(()=>{const node=document.createElement('div');gl.domElement.parentElement?.appendChild(node);overlay.current=createRoot(node);return ()=>{const root=overlay.current;overlay.current=null;queueMicrotask(()=>{root?.unmount();node.remove();});};},[gl]);
  useEffect(()=>{overlay.current?.render(<M31Overlay report={report} metrics={metrics} action={action}/>);},[report,metrics,action]);
  const elapsed=useRef(0),collapsed=useRef(false);
  const revision=useRef(onRevision); revision.current=onRevision;
  useEffect(()=>{if(!structuralEngine)for(const id of failedIds)engine.consume({type:'integrity',elementId:id,remaining:0,source:'fracture'});},[engine,failedIds,structuralEngine]);
  useEffect(()=>system.subscribe(event=>{
    if(event.type==='fracture:reset'){engine.reset();lastDetachFeedback.current=-Infinity;lastCollapseBus.current=-Infinity;collapsed.current=false;elapsed.current=0;bus.emit({type:'reset'});setTelemetryReset(v=>v+1);setMetrics(null);setAction(null);const next=readReport(false);lastReport.current=next;setReport(next);return;}
    const r=event.result;
    // Industrial BuildingAssembly owns the damage snapshot and release
    // schedule. Avoid a full graph evaluation for every emitted crumble chip.
    if(!structuralEngine)engine.consume({type:'integrity',elementId:r.partId,remaining:r.structuralIntegrityChanges.after,source:'fracture'});
    if(!structuralEngine && event.source!=='detach' && r.survivingClusters.length>1){
      const state=system.getState(r.partId);
      const isVerticalPart=state.part.kind==='column'||state.part.kind==='wall';
      const neighbors=parts.filter(p=>{
        if(p.id===r.partId || p.kind==='window' || p.kind==='door' || p.kind==='detail')return false;
        const elem=engine.elements.get(p.id);
        if(elem && (elem.integrity===0 || elem.state==='destroyed' || elem.state==='unstable' || elem.state==='overloaded' || elem.state==='releasing' || elem.state==='falling' || elem.state==='settled')) return false;
        if(legacyUnsupported && legacyUnsupported.has(p.id))return false;
        return partsTouch(p,state.part as BuildingPartSpec);
      });
      for(const cluster of r.survivingClusters){
        const cells=new Set(cluster.cellIds);
        const clusterPoints=state.cells.filter(c=>cells.has(c.id)).flatMap(c=>
          c.polygon.map(([u,v])=>localToWorld(state.part,vecLocal(u,v,0,state.axes))));
        let clusterMinY=Infinity;
        for(const pt of clusterPoints) if(pt[1]<clusterMinY) clusterMinY=pt[1];
        const anchored=clusterPoints.some(point=>
          point[1]<=.15 || neighbors.some(p=>{
            const b=getPartBounds(p);
            if(isVerticalPart && p.kind!=='foundation' && b.max[1]>clusterMinY+.45) return false;
            return b.min[1]<=clusterMinY+.25 &&
              point.every((v,i)=>v>=b.min[i]-.3 && v<=b.max[i]+.3);
          }));
        // Leave substantial detached upper chunks for BuildingAssembly's StructuralDebris handoff;
        // immediately shed small orphaned chips into DebrisPool.
        if(!anchored && cluster.volume<=state.originalVolume*.18) {
          system.detachCluster(r.partId,cluster.id);
        }
      }
    }
    if(!suppressRevisionRef?.current){
      revision.current(r.partId,system.getPartRevision(r.partId));
    }
    const now=performance.now();
    const sourcePart=partMap.get(r.partId);
    const sourceMaterial=system.hasPart(r.partId)?system.getState(r.partId).part.material:sourcePart?.material;
    // Industrial dust follows actual removed material, not a tool click or a
    // distant part centroid. Emission remains independent of HUD throttling.
    const dustMat=sourceMaterial?toDustFeedbackMaterial(sourceMaterial):null;
    if(system.config.gravityFirst && r.removedVolume>0 && sourcePart && dustMat){
      const palette=dustPaletteForMaterial(sourceMaterial??dustMat);
      let x=0,y=0,z=0,weight=0;
      for(const chip of r.debris){
        x+=chip.position[0]*chip.volume;y+=chip.position[1]*chip.volume;z+=chip.position[2]*chip.volume;weight+=chip.volume;
      }
      const position: [number,number,number]=weight>1e-9?[x/weight,y/weight,z/weight]:sourcePart.position;
      bus.emit({
        type:'dust',
        id:r.partId,
        position,
        material:dustMat,
        strength:Math.min(1,Math.sqrt(r.removedVolume)*.72*palette.strengthScale),
        source:event.source==='detach'?'collapse':'fracture',
        volume:r.removedVolume,
      });
    }
    const rateLimited=Boolean(structuralEngine && event.source==='detach');
    if(r.removedVolume>0 && sourcePart && (!rateLimited || now-lastDetachFeedback.current>=120)){
      if(rateLimited)lastDetachFeedback.current=now;
      const p=sourcePart;
      const feedbackMat=toFeedbackMaterial(sourceMaterial??p.material);
      setAction(fractureConfirmation({kind:p.kind,removedVolume:r.removedVolume,
        remainingIntegrity:r.structuralIntegrityChanges.after,detached:event.source==='detach'}));
      gl.domElement.dispatchEvent(new CustomEvent('m3-simulation-event',{detail:{type:event.source==='detach'?'collapse':'impact',position:p.position,radius:14,severity:.8}}));
      bus.emit({type:'fracture',id:r.partId,position:p.position,material:feedbackMat,strength:Math.min(1,Math.sqrt(r.removedVolume)*.85)});
      if(event.source==='detach' && r.removedVolume>=0.18 && now-lastCollapseBus.current>=280){
        lastCollapseBus.current=now;
        bus.emit({type:'collapse',id:r.partId,position:p.position,material:feedbackMat,strength:Math.min(1,0.35+r.removedVolume*0.45)});
      }
      sendCameraEffect(gl.domElement,{type:event.source==='detach'?'collapse-start':'impact',point:p.position,magnitude:.5});
    }
    // Legacy scenes retain immediate reporting. Industrial reports the
    // authoritative assessment at its existing 10 Hz cadence.
    if(!structuralEngine){
      syncLegacy();
      const next=readReport(collapsed.current);
      if(reportSignature(next)!==reportSignature(lastReport.current)){
        lastReport.current=next;setReport(next);
      }
    }
  }),[system,engine,bus,parts,partMap,gl,failedIds,legacyUnsupported,readReport,structuralEngine,suppressRevisionRef]);
  useFrame((_,dt)=>{
    if(playbackRate<=0)return;
    elapsed.current+=dt*playbackRate;
    if(elapsed.current<.1)return; elapsed.current=0;
    // Observe stability transitions without issuing a second independent
    // collapse. BuildingAssembly is the sole owner of release waves / Rapier.
    if(!structuralEngine)syncLegacy();
    collapsed.current ||= failedIds.some(id=>{
      const kind=partMap.get(id)?.kind;
      return kind==='foundation'||kind==='column'||kind==='wall'||kind==='beam'||kind==='slab'||kind==='roof';
    });
    const next=readReport(collapsed.current);
    if(reportSignature(next)!==reportSignature(lastReport.current)){
      const notice=transitionConfirmation(lastReport.current,next);if(notice)setAction(notice);
      lastReport.current=next;setReport(next);
    }
  });
  const getRigidBodyCounts=useCallback(()=>{
    let active=0,sleeping=0;
    world.forEachRigidBody(body=>{
      if(!body.isDynamic())return;
      if(body.isSleeping())sleeping++;
      else active++;
    });
    return {active,sleeping,totalDynamic:active+sleeping};
  },[world]);
  const getDebrisCount=useCallback(()=>system.debrisPool.visibleInstanceCount,[system]);
  return <><EffectRenderer bus={bus} quality={quality} muted={muted} industrial={system.config.gravityFirst===true} playbackRate={playbackRate}/>
    <TelemetryProbe onMetrics={onMetrics} getRigidBodyCounts={getRigidBodyCounts} getDebrisCount={getDebrisCount} maxEfficiencyTier={maxEfficiencyTier} onEfficiencyTierChange={onEfficiencyTierChange} resetToken={telemetryReset}/></>;
}
