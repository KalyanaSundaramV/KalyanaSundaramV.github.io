/** Use with the existing FrameProfiler. Pass only valid, visible-tab durations.
 * Does not own RAF, renderer counters, or React state.
 */
export interface FrameStatistics {
  samples:number; fps:number|null; averageMs:number|null;
  onePercentLowFps:number|null; p50Ms:number|null; p95Ms:number|null;
  p99Ms:number|null; worstMs:number|null;
}
export function summarizeFrameTimes(frames:readonly number[]):FrameStatistics {
  const sorted=frames.filter(ms=>Number.isFinite(ms)&&ms>0).sort((a,b)=>a-b);
  const samples=sorted.length;
  if(!samples)return {samples:0,fps:null,averageMs:null,onePercentLowFps:null,p50Ms:null,p95Ms:null,p99Ms:null,worstMs:null};
  let total=0,slow=0;
  const count=Math.max(1,Math.ceil(samples*.01));
  for(let i=0;i<samples;i++){total+=sorted[i];if(i>=samples-count)slow+=sorted[i];}
  const q=(p:number)=>sorted[Math.max(0,Math.ceil(samples*p)-1)];
  return {samples,fps:1000*samples/total,averageMs:total/samples,onePercentLowFps:1000*count/slow,p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99),worstMs:sorted[samples-1]};
}
