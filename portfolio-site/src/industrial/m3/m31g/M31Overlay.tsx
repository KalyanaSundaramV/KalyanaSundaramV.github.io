import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {ActionConfirmation,BenchmarkPhase,FrameMetrics,StructuralReport} from './types';
import {BENCHMARK_PHASES,BENCHMARK_WINDOW_MS,BenchmarkRecorder,scenarioValidation} from './benchmarks';
import './m31g.css';

const fmt=(v:number|null,suffix='')=>v===null?'N/A':`${Math.round(v*10)/10}${suffix}`;
function fmtDirection(dir:readonly [number,number]|null):string{
  if(!dir)return 'N/A';
  const [x,z]=dir;
  const ns=Math.abs(z)>.35?(z>0?'South (+Z)':'North (-Z)'):'';
  const ew=Math.abs(x)>.35?(x>0?'East (+X)':'West (-X)'):'';
  const label=[ns,ew].filter(Boolean).join('-');
  return label?`${label} (${x.toFixed(2)}, ${z.toFixed(2)})`:`(${x.toFixed(2)}, ${z.toFixed(2)})`;
}
function Counts({label,value}: {label:string;value:string}){
  return <div className="m31g-stat"><dt>{label}</dt><dd>{value}</dd></div>;
}
function downloadJSON(filename:string,value:unknown){
  const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function M31Overlay({report,metrics,action}:{
  report:StructuralReport;metrics:FrameMetrics|null;action:ActionConfirmation|null;
}){
  const [contrast,setContrast]=useState(false);
  const [phase,setPhase]=useState<BenchmarkPhase>('intact');
  const [benchmarkLabel,setBenchmarkLabel]=useState('Ready');
  const [resultCount,setResultCount]=useState(0);
  const recorder=useRef(new BenchmarkRecorder());
  const lastObserved=useRef<number|null>(null);
  const validation=useMemo(()=>scenarioValidation(phase,report),[phase,report]);
  useEffect(()=>{
    if(!metrics||lastObserved.current===metrics.observedAtMs)return;
    lastObserved.current=metrics.observedAtMs;
    if(!recorder.current.activePhase)return;
    const finished=recorder.current.sample(performance.now(),metrics,report);
    if(finished){
      setBenchmarkLabel(finished.valid?'Recorded: valid':'Recorded: invalid — '+finished.invalidReason);
      setResultCount(recorder.current.allResults.length);
    }
  },[metrics,report]);
  const begin=()=>{
    if(!report.ready)return;
    recorder.current.start(phase,performance.now(),report);
    setBenchmarkLabel(validation?'Recording (scenario invalid: '+validation+')':'Recording 12-second window…');
  };
  const content = <aside className={`m31g-dock ${contrast?'m31g-contrast':''}`} aria-label="Demolition status and diagnostics">
    <details className="m31g-disclosure">
      <summary className="m31g-toggle">
        <span>Structural telemetry <strong>{report.phase}</strong></span>
        <span className="m31g-toggle-integrity">{fmt(report.shellIntegrityPct,'%')} integrity</span>
      </summary>
      <div className="m31g-core">
      <header className="m31g-head">
        <span className="m31g-eyebrow">Structural telemetry · simulation</span>
        <strong className="m31g-phase" role="status" aria-live="polite">{report.phase}</strong>
      </header>
      <dl className="m31g-primary">
        <Counts label="Shell integrity" value={fmt(report.shellIntegrityPct,'%')}/>
        <Counts label="Active debris" value={String(report.activeDebris)}/>
      </dl>
      <p className="m31g-next">{report.nextStep}</p>
      {action&&<div className={`m31g-action m31g-${action.severity}`} role="status" aria-live="polite">
        <b>{action.title}</b><span>{action.detail}</span>
      </div>}
      <details className="m31g-expand">
        <summary>Structural details <span aria-hidden="true">＋</span></summary>
        <dl className="m31g-details">
          <Counts label="Gravity stability" value={report.stabilityStatus??'N/A'}/>
          <Counts label="Overturning vector" value={fmtDirection(report.overturningDirection)}/>
          <Counts label="Shell members remaining" value={`${report.shellRemaining} / ${report.shellTotal}`}/>
          <Counts label="Upper floor members" value={`${report.upperRemaining} / ${report.upperTotal}`}/>
          <Counts label="Critical supports" value={`${report.criticalSupportsRemaining} / ${report.criticalSupportsTotal}`}/>
          <Counts label="Damaged material volume" value={fmt(report.damagedMaterialPct,'%')}/>
          <Counts label="Unstable sections" value={String(report.unstableSections)}/>
          <Counts label="Unsupported clusters" value={String(report.unsupportedClusters)}/>
          <Counts label="Compound falling clusters" value={String(report.activeCompoundClusters)}/>
          <Counts label="Falling structural bodies" value={String(report.activeFallingStructuralBodies)}/>
          <Counts label="Settled debris" value={String(report.settledDebris)}/>
        </dl>
        <p className="m31g-note">Shell integrity is an average of structural member integrities. Material loss is fracture-removed volume / registered material volume. These are not interchangeable.</p>
      </details>
      <details className="m31g-expand">
        <summary>Performance diagnostics <span aria-hidden="true">＋</span></summary>
        <dl className="m31g-details">
          <Counts label="FPS (measured)" value={fmt(metrics?.fps??null)}/>
          <Counts label="Avg frame time" value={fmt(metrics?.frameTimeMs??null,' ms')}/>
          <Counts label="1% low FPS" value={fmt(metrics?.frame1PctLowFps??null)}/>
          <Counts label="Frame p50 / p95 / p99" value={metrics?`${fmt(metrics.frameP50Ms)} / ${fmt(metrics.frameP95Ms)} / ${fmt(metrics.frameP99Ms)} ms`:'N/A'}/>
          <Counts label="Worst frame" value={fmt(metrics?.frameMaxMs??null,' ms')}/>
          <Counts label="Frames > 33.3 ms" value={metrics?`${metrics.frameSpikes} / ${metrics.samples}`:'N/A'}/>
          <Counts label="Dynamic bodies (awake / sleep)" value={metrics&&metrics.activeRigidbodies!==null&&metrics.sleepingRigidbodies!==null?`${metrics.activeRigidbodies} / ${metrics.sleepingRigidbodies} (${metrics.totalDynamicRigidbodies??metrics.activeRigidbodies+metrics.sleepingRigidbodies})`:'N/A'}/>
          <Counts label="Physics steps / s" value={fmt(metrics?.physicsStepsPerSec??null)}/>
          <Counts label="Debris descriptors" value={fmt(metrics?.debrisCount??null)}/>
          <Counts label="GPU draw calls (all passes)" value={fmt(metrics?.drawCalls??null)}/>
          <Counts label="Triangles (all passes)" value={fmt(metrics?.triangleEstimate??null)}/>
          <Counts label="GPU frame time" value={fmt(metrics?.gpuTimeMs??null,' ms')}/>
          <Counts label="Efficiency governor" value={metrics?`Tier ${metrics.efficiencyTier} (${metrics.governorReason})`:'N/A'}/>
        </dl>
        <p className="m31g-note">Renderer figures reflect all passes from the previous completed frame; 1% low FPS uses the slowest 1% frame average. Unavailable metrics remain N/A.</p>
        <section className="m31g-benchmark" aria-label="Repeatable benchmark">
          <label htmlFor="m31g-phase-select">Benchmark scenario</label>
          <select id="m31g-phase-select" value={phase} onChange={e=>setPhase(e.target.value as BenchmarkPhase)} disabled={!!recorder.current.activePhase}>
            {BENCHMARK_PHASES.map(p=><option key={p} value={p}>{p.replaceAll('-',' ')}</option>)}
          </select>
          <button type="button" onClick={begin} disabled={!report.ready||!!recorder.current.activePhase}>
            {recorder.current.activePhase?`Recording ${BENCHMARK_WINDOW_MS/1000}s…`:'Record scenario'}
          </button>
          <span className="m31g-benchmark-status">{benchmarkLabel}</span>
          <button type="button" onClick={()=>downloadJSON('m31g-benchmark.json',{
            collectedAt:new Date().toISOString(),
            windowMs:BENCHMARK_WINDOW_MS,
            caveat:'Observational benchmark only: no prescribed machine hardware or automated destruction.',
            results:recorder.current.allResults,
          })} disabled={resultCount===0}>Export JSON ({resultCount})</button>
        </section>
      </details>
      <label className="m31g-accessibility">
        <input type="checkbox" checked={contrast} onChange={e=>setContrast(e.target.checked)}/>
        High-contrast HUD
      </label>
      </div>
    </details>
  </aside>;
  // HUD-only portal: the telemetry root is still owned by LiveIntegration, but
  // its DOM shares the same scrollable column as Contract and target feedback.
  const slot = typeof document === 'undefined' ? null :
    document.querySelector('[data-w04-telemetry-slot]');
  return slot ? createPortal(content, slot) : content;
}
