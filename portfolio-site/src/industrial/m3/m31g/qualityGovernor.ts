/** Pure policy; call once per NON-OVERLAPPING measured window, approximately 1s.
 * No renderer mutations. Tiers are efficiency tiers within the chosen art preset,
 * not the user's Low/Medium/High graphics presets. Only approved knobs may be bound.
 */
export type EfficiencyTier=0|1|2|3;
export interface QualityWindow {
  readonly nowMs:number;
  readonly durationMs:number;
  readonly samples:number;
  readonly fps:number|null;
  readonly onePercentLowFps:number|null;
  readonly p95Ms:number|null;
  readonly visible:boolean;
  readonly gpuBound:boolean|null;
}
export interface QualityDecision {
  readonly tier:EfficiencyTier;
  readonly changed:boolean;
  readonly reason:'hold'|'pressure'|'recovery'|'invalid'|'cpu-or-unknown'|'at-limit';
}
export class QualityGovernor {
  private tier:EfficiencyTier=0;
  private pressure=0;
  private recovery=0;
  private lastSample=-Infinity;
  private lastChange=-Infinity;
  constructor(private readonly maxTier:EfficiencyTier=0){}
  reset(){this.tier=0;this.pressure=0;this.recovery=0;this.lastSample=-Infinity;this.lastChange=-Infinity;}
  update(w:QualityWindow):QualityDecision {
    const result=(reason:QualityDecision['reason'],changed=false):QualityDecision=>({tier:this.tier,changed,reason});
    const valid=(v:number|null):v is number=>v!==null&&Number.isFinite(v)&&v>0;
    if(!w.visible||!Number.isFinite(w.nowMs)||w.nowMs<=this.lastSample||!Number.isFinite(w.durationMs)||w.durationMs<750||w.samples<20||!valid(w.fps)||!valid(w.onePercentLowFps)||!valid(w.p95Ms)){
      this.pressure=0;this.recovery=0;return result('invalid');
    }
    this.lastSample=w.nowMs;
    const under=w.fps<58||w.onePercentLowFps<58||w.p95Ms>1000/58;
    const healthy=w.fps>=59.5&&w.onePercentLowFps>=58&&w.p95Ms<=1000/59;
    this.pressure=under?this.pressure+1:0;
    this.recovery=healthy?this.recovery+1:0;
    if(under&&w.gpuBound!==true){this.pressure=0;return result('cpu-or-unknown');}
    if(w.nowMs-this.lastChange<5000)return result('hold');
    if(this.pressure>=3){
      this.pressure=0;this.recovery=0;
      if(this.tier>=this.maxTier)return result('at-limit');
      this.tier=(this.tier+1) as EfficiencyTier;this.lastChange=w.nowMs;return result('pressure',true);
    }
    if(this.recovery>=10&&this.tier>0){
      this.pressure=0;this.recovery=0;
      this.tier=(this.tier-1) as EfficiencyTier;this.lastChange=w.nowMs;return result('recovery',true);
    }
    return result('hold');
  }
}
