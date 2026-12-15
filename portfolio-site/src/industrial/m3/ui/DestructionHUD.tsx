import React from "react";
import type {StructuralSnapshot} from "../feedback/contracts";
import {demolitionState,nextStep,percent} from "../feedback/structuralStatus";
export function DestructionHUD({snapshot,highContrast=false}:{snapshot:StructuralSnapshot;highContrast?:boolean}){
 const state=demolitionState(snapshot);
 return <section aria-label="Structural demolition status" aria-live="polite" style={{boxSizing:"border-box",width:"min(340px, calc(100vw - 24px))",maxHeight:"min(48dvh, 410px)",overflowY:"auto",overflowWrap:"anywhere",padding:12,borderRadius:10,background:highContrast?"#000":"rgba(13,22,27,.94)",color:"#fff",border:"1px solid #e9b786",font:"13px/1.5 system-ui",textShadow:"none",pointerEvents:"auto"}}>
 <strong style={{display:"block",fontSize:15}}>Structural demolition</strong>
 <div role="status">{state}</div>
 <div>Shell integrity: {snapshot.simulationReady?`${percent(snapshot.shellIntact,snapshot.shellTotal)}% (${snapshot.shellIntact}/${snapshot.shellTotal})`:"—"}</div>
 <div>Upper-floor parts remaining: {snapshot.upperRemaining}/{snapshot.upperTotal}</div>
 <div>Critical supports remaining: {snapshot.supportsRemaining}/{snapshot.supportsTotal}</div>
 <div>Unstable / unsupported clusters: {snapshot.unstableClusters} / {snapshot.unsupportedClusters}</div>
 <div>Active falling debris: {snapshot.fallingDebris}</div>
 <p style={{margin:"8px 0 0",color:highContrast?"#fff":"#f6d1a6"}}>{nextStep(snapshot)}</p>
 </section>
}
