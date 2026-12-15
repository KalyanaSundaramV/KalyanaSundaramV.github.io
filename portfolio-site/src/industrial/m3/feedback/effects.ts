import type {FeedbackEvent,Vec3,ShakeRequest} from "./contracts";
export type EffectKind = "dust"|"spark"|"flash"|"flame"|"trail"|"crack"|"stress";
export type EffectParticle = {kind:EffectKind; position:Vec3; born:number; lifetime:number; strength:number; id:string};
export type EffectBudget = {capacity:number; maxPerSecond:number; flashStrength:number; audio:boolean};
export const EFFECT_BUDGETS = {
 low:{capacity:24,maxPerSecond:12,flashStrength:0.12,audio:true},
 medium:{capacity:64,maxPerSecond:30,flashStrength:0.18,audio:true},
 high:{capacity:120,maxPerSecond:60,flashStrength:0.24,audio:true},
 ultra:{capacity:200,maxPerSecond:100,flashStrength:0.3,audio:true}
} as const satisfies Record<string,EffectBudget>;
export class EffectPool {
 readonly particles:EffectParticle[]=[];
 private windowStart=0;private emitted=0;private sequence=0;
 constructor(public budget:EffectBudget=EFFECT_BUDGETS.medium){}
 clear(){this.particles.length=0;this.emitted=0;this.windowStart=0}
 update(now:number){for(let i=this.particles.length-1;i>=0;i--)if(now-this.particles[i].born>=this.particles[i].lifetime)this.particles.splice(i,1)}
 spawn(kind:EffectKind,position:Vec3,strength:number,now:number){
  if(now-this.windowStart>=1000){this.windowStart=now;this.emitted=0}
  if(this.emitted>=this.budget.maxPerSecond)return;
  this.update(now);
  if(this.particles.length>=this.budget.capacity)this.particles.shift();
  const lifetime=kind==="flash"?110:kind==="spark"?260:kind==="flame"?450:kind==="trail"?500:kind==="crack"?850:kind==="stress"?700:1100;
  this.particles.push({kind,position,born:now,lifetime,strength:Math.min(kind==="flash"?this.budget.flashStrength:1,Math.max(0,strength)),id:String(++this.sequence)});
  this.emitted++;
 }
 accept(event:FeedbackEvent,now:number,shake?:(request:ShakeRequest)=>void){
  if(event.type==="reset"){this.clear();return}
  if(event.type==="action")return;
  if(event.type==="impact"||event.type==="fracture"){
   this.spawn(event.material==="metal"?"spark":"dust",event.position,event.strength,now);
   if(event.type==="fracture")this.spawn("crack",event.position,event.strength,now);
  }else if(event.type==="collapse"){
   this.spawn("dust",event.position,event.strength,now);
   this.spawn("trail",event.position,event.strength,now);
   shake?.({type:"camera-shake-request",amplitude:Math.min(0.3,event.strength*0.12),durationMs:240,source:"m3-feedback"});
  }else if(event.type==="stress")this.spawn("stress",event.position,event.strength,now);
 }
}
