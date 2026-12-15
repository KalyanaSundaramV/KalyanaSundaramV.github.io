import type {BenchmarkPhase,BenchmarkResult,FrameMetrics,StructuralReport} from './types';
export const BENCHMARK_WINDOW_MS=12000;
export const BENCHMARK_PHASES:readonly BenchmarkPhase[]=['intact','active-destruction','full-collapse'];
export function scenarioValidation(phase:BenchmarkPhase,report:StructuralReport):string|null{
  if(!report.ready)return 'Structural simulator is not ready';
  if(phase==='intact' && report.phase!=='Structure Intact')return `Expected Structure Intact, got ${report.phase}`;
  if(phase==='active-destruction' &&
    !['Partial Damage','Structural Instability','Partial Collapse'].includes(report.phase))
    return `Expected active destruction, got ${report.phase}`;
  if(phase==='full-collapse' &&
    !['Shell Cleared','Debris Settling'].includes(report.phase))
    return `Expected cleared shell, got ${report.phase}`;
  return null;
}
function maxObserved(samples:readonly FrameMetrics[],get:(m:FrameMetrics)=>number|null):number|null {
  const values=samples.map(get).filter((v):v is number=>v!==null);
  return values.length?Math.max(...values):null;
}
function median(numbers:readonly number[]):number|null {
  if(!numbers.length)return null;
  const sorted=[...numbers].sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
/**
 * Fixed-duration observational benchmark, not a physics scenario driver.
 * The operator establishes the three scenarios and clicks record once each.
 * Results are invalid if the expected state is not observed throughout.
 */
export class BenchmarkRecorder {
  private active:BenchmarkPhase|null=null;
  private startedAt=0;
  private readings:FrameMetrics[]=[];
  private invalidReason:string|null=null;
  private results:BenchmarkResult[]=[];
  start(phase:BenchmarkPhase,atMs:number,report:StructuralReport):void{
    if(this.active)throw new Error('Finish previous benchmark first');
    this.active=phase;this.startedAt=atMs;this.readings=[];
    this.invalidReason=scenarioValidation(phase,report);
  }
  sample(atMs:number,metrics:FrameMetrics,report:StructuralReport):BenchmarkResult|null{
    if(!this.active)return null;
    this.readings.push(metrics);
    this.invalidReason??=scenarioValidation(this.active,report);
    if(atMs-this.startedAt<BENCHMARK_WINDOW_MS)return null;
    return this.finish(atMs);
  }
  finish(atMs:number):BenchmarkResult|null{
    if(!this.active)return null;
    const phase=this.active;
    const durationMs=Math.max(0,atMs-this.startedAt);
    const invalidReason=this.invalidReason
      ??(durationMs<BENCHMARK_WINDOW_MS?'Recording stopped before 12-second window':null)
      ??(this.readings.length<5?'Insufficient telemetry samples (<5)':null);
    const medianFps=median(this.readings.map(m=>m.fps).filter((v):v is number=>v!==null));
    const outcome:BenchmarkResult={
      phase,durationMs,valid:!invalidReason,invalidReason,
      samples:this.readings.length,medianFps,
      worstFrameP95Ms:maxObserved(this.readings,m=>m.frameP95Ms),
      peakDrawCalls:maxObserved(this.readings,m=>m.drawCalls),
      peakTriangles:maxObserved(this.readings,m=>m.triangleEstimate),
      peakActiveRigidbodies:maxObserved(this.readings,m=>m.activeRigidbodies),
      peakDebris:maxObserved(this.readings,m=>m.debrisCount),
      collectedAt:new Date().toISOString(),
    };
    this.active=null;this.readings=[];this.invalidReason=null;
    this.results.push(outcome);
    return outcome;
  }
  reset(){this.active=null;this.readings=[];this.results=[];this.invalidReason=null;}
  get activePhase(){return this.active;}
  get allResults():readonly BenchmarkResult[]{return this.results;}
}
