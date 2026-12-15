import {
  atDistance, distanceXZ, edgeHitsObstacle, edgeLength, lerpAngle,
  segmentHitsObstacle, stableUnit, withinObstacle
} from "./geometry";
import { BUDGETS } from "./types";
import {
  approach, brakingSpeed, clamp, dimensionsFor, expDamping, followingGap,
  steeringForCurvature, footprintPenetration, sweptFootprintPenetration,
  safeStoppingDistance
} from "./vehicleDynamics";
const FIXED_STEP=1/30;
const MAX_SUBSTEPS=8;
const VEHICLE_DECELERATION=5.6;
import type {
  AgentBudget, AgentEvent, AgentSnapshot, AgentSpec, AgentState,
  GraphicsBudget, GraphEdge, Obstacle, PathEdge, Point, RoadGraph
} from "./types";

type Internal = {
  spec: AgentSpec; edgeId: string; progress: number; pos: Point; heading: number;
  speed: number; state: AgentState; desiredSpeed: number; phase: number;
  reaction: number; reactionTime: number; flightTime: number;
  dangerPoint?: Point; dangerUntil?: number; lastDangerCallout?: boolean;
  idleTime: number; stoppedTime: number; switchCount: number; accumulator: number;
  interactionUntil: number; nextInteraction: number;
  callout?: string; calloutUntil: number; lastCalloutAt: number;
  wheelAngle:number; steeringAngle:number; braking:boolean; backedMeters:number;
  plannedEdge?:string; waitAge:number; recentRoads:string[]; nextRouteReviewAt:number;
  ownedJunction?:string; ownedEdgeId?:string; ownedProgress?:number;
  backoffLeft:number; lastBackoffAt:number; yieldUntil:number;
};
type Listener = (event: AgentEvent) => void;
function pointSegmentDistance(p:Point,a:Point,b:Point):number{
  const dx=b[0]-a[0],dz=b[2]-a[2];
  const t=clamp(((p[0]-a[0])*dx+(p[2]-a[2])*dz)/(dx*dx+dz*dz||1),0,1);
  return Math.hypot(p[0]-a[0]-t*dx,p[2]-a[2]-t*dz);
}
const messages: Record<string, readonly string[]> = {
  impact: ["💥 WHOA!", "😳 Did you see that?!", "🚧 Is everyone okay?"],
  dust: [
    "😷 Watch out — demolition dust!",
    "🤧 Cough... concrete dust everywhere!",
    "🧱 Dust is rolling off that wall!",
    "🚧 Thick grit in the air — step back!",
    "😷 That rubble kicked up a dust cloud!",
    "🤧 Getting dirt in my eyes — clear out!",
    "🚧 Better stay upwind of that dust!",
    "😷 Masonry dust — give it some room!",
  ],
  collapse: ["🏃 I'm outta here!", "😳 That was close!", "💥 What a crash!"],
  blocked: ["🚧 Road's blocked!", "🚚 Delivery's going to be late...", "😅 I just washed this car!"],
  waiting: ["🚶 After you!", "🚦 Just a moment...", "😬 Little crowded here!"]
};
function validPoint(p: Point): boolean {
  return p.length===3 && p.every(Number.isFinite);
}
export function validateRoadGraph(graph: RoadGraph): string[] {
  const issues:string[]=[];
  if(graph.coordinateSystem!=="three-world-xz") issues.push("coordinateSystem must be three-world-xz");
  const edges=[...graph.lanes,...graph.sidewalks,...graph.crossings];
  const ids=new Set<string>();
  for(const edge of edges){
    if(ids.has(edge.id)) issues.push(`Duplicate edge ${edge.id}`);
    ids.add(edge.id);
    if(edge.points.length<2 || edgeLength(edge)<0.02 || !edge.points.every(validPoint))
      issues.push(`Invalid polyline ${edge.id}`);
    if(edge.kind==="lane" && (!(edge.speedLimit>0))) issues.push(`Invalid speed ${edge.id}`);
    if(edge.kind!=="lane" && !(edge.width>0)) issues.push(`Invalid width ${edge.id}`);
  }
  for (const edge of edges) for (const next of edge.next) {
    const target=edges.find(v=>v.id===next);
    if (!target) issues.push(`Unknown connection ${edge.id} => ${next}`);
    else {
      if ((edge.kind==="lane") !== (target.kind==="lane"))
        issues.push(`Illegal mode transfer ${edge.id} => ${next}`);
      if(distanceXZ(edge.points.at(-1)!,target.points[0])>0.45)
        issues.push(`Discontinuous route ${edge.id} => ${next}`);
    }
  }
  for(const obs of graph.obstacles){
    if(![obs.minX,obs.maxX,obs.minZ,obs.maxZ].every(Number.isFinite) ||
      obs.minX>obs.maxX || obs.minZ>obs.maxZ) issues.push(`Invalid obstacle ${obs.id}`);
  }
  return issues;
}
export class AgentsController {
  private graph: RoadGraph;
  private edges = new Map<string,PathEdge>();
  private lengths = new Map<string,number>();
  private sustainable = new Map<string,Set<string>>();
  private junctionClaims=new Map<string,string>();
  private zoneProgress=new Map<string,{id:string;progress:number}[]>();

  private actors:Internal[]=[];
  private blocked=new Set<string>();
  private hazards:Obstacle[]=[];
  private listeners=new Set<Listener>();
  private clock=0;
  private budget:AgentBudget;
  private frameAccumulator=0;
  private previous=new Map<string,AgentSnapshot>();
  private originalSpecs:readonly AgentSpec[]=[];
  private seenEventIds:string[]=[];
  constructor(graph:RoadGraph, specs:readonly AgentSpec[], quality:GraphicsBudget="medium"){
    this.budget=BUDGETS[quality];
    this.graph=graph;
    this.assignGraph(graph);
    this.assignSpecs(specs);
  }
  private assignGraph(graph: RoadGraph){
    const errors=validateRoadGraph(graph);
    if(errors.length) throw new Error(`M3-E invalid graph:\n${errors.join("\n")}`);
    this.graph=graph;
    this.edges=new Map([...graph.lanes,...graph.sidewalks,...graph.crossings].map(e=>[e.id,e]));
    this.lengths=new Map([...this.edges].map(([id,e])=>[id,edgeLength(e)]));
    this.recomputeSustainableRoutes();
    this.junctionClaims.clear();
    this.buildZoneProgress();
  }
  private assignSpecs(specs:readonly AgentSpec[]){
    this.originalSpecs=specs.slice();
    const unique=new Set<string>();
    this.actors=specs.flatMap(spec=>{
      if(unique.has(spec.id)) throw new Error(`Duplicate agent ${spec.id}`);
      unique.add(spec.id);
      const edge=this.edges.get(spec.edgeId);
      if(!edge || (spec.kind==="vehicle")!==(edge.kind==="lane"))
        throw new Error(`Agent ${spec.id} has illegal edge ${spec.edgeId}`);
      const len=this.lengths.get(spec.edgeId)!;
      const progress=Math.max(0,Math.min(len-0.02,spec.progress??0));
      const transform=atDistance(edge.points,progress);
      const desiredSpeed=Math.max(0.25,Math.min(10,spec.speed??(spec.kind==="vehicle"?4.5:1.15)));
      return [{
        spec,edgeId:edge.id,progress,pos:transform.position,heading:transform.heading,
        speed:Math.min(desiredSpeed,1.5),state:spec.kind==="vehicle"?"driving" as const:"walking" as const,
        desiredSpeed,phase:stableUnit(spec.id)*Math.PI*2,
        reaction:0,reactionTime:0,flightTime:0,idleTime:0,stoppedTime:0,switchCount:0,
        accumulator:0,interactionUntil:0,nextInteraction:8+stableUnit(spec.id+"rest")*9,
        calloutUntil:0,lastCalloutAt:-100,
        wheelAngle:0,steeringAngle:0,braking:false,backedMeters:0,waitAge:0,backoffLeft:0,lastBackoffAt:-100,yieldUntil:0,nextRouteReviewAt:0,recentRoads:[(edge as {roadId?:string}).roadId??edge.id]
      }];
    });
  }
  /** Hot-swap with an organic road graph; caller supplies new edge-mapped spawns. */
  replaceGraph(graph:RoadGraph,specs:readonly AgentSpec[]):void {
    this.assignGraph(graph);this.assignSpecs(specs);
    this.blocked.clear();this.hazards=[];this.clock=0;this.frameAccumulator=0;this.previous.clear();this.junctionClaims.clear();this.seenEventIds.length=0;this.recomputeSustainableRoutes();
  }
  /** Full deterministic reset without re-instantiating React or the physics scene. */
  reset():void {
    this.assignSpecs(this.originalSpecs);
    this.blocked.clear();this.hazards=[];this.clock=0;this.frameAccumulator=0;
    this.previous.clear();this.junctionClaims.clear();this.seenEventIds.length=0;this.recomputeSustainableRoutes();
  }
  setQuality(quality:GraphicsBudget):void {this.budget=BUDGETS[quality];}
  getBudget():Readonly<AgentBudget>{return this.budget;}
  getRoadGraph():RoadGraph{return this.graph;}
  setHazards(hazards: readonly Obstacle[]):void {
    this.hazards=[...hazards];
    for(const a of this.actors)if(a.spec.kind==="vehicle")a.plannedEdge=undefined;
    this.recomputeSustainableRoutes();
    for (const a of this.actors) {
      if (!this.hazards.some(o=>withinObstacle(a.pos,o,a.spec.kind==="vehicle"?.35:.18))) continue;
      // Re-seat only along a valid navigation edge: no walking inside rubble.
      const edge=this.edges.get(a.edgeId)!;
      const len=this.lengths.get(a.edgeId)!;
      for (let d=.25;d<=3;d+=.25){
        let found=false;
        for (const candidate of [a.progress-d,a.progress+d]){
          if(candidate<0 || candidate>len)continue;
          const p=atDistance(edge.points,candidate).position;
          if([...this.graph.obstacles,...this.hazards].some(o=>withinObstacle(p,o,.23)))continue;
          if(this.actors.some(b=>b!==a&&distanceXZ(b.pos,p)<.55))continue;
          a.progress=candidate;a.pos=p;a.speed=0;
          a.state=a.spec.kind==="pedestrian"?"reacting":"stopped";
          found=true;break;
        }
        if(found)break;
      }
    }
  }
  onEvent(listener:Listener):()=>void{this.listeners.add(listener);return ()=>this.listeners.delete(listener);}
  dispatch(event:AgentEvent):void{
    if(event.id){
      if(this.seenEventIds.includes(event.id)) return;
      this.seenEventIds.push(event.id);
      if(this.seenEventIds.length>32)this.seenEventIds.shift();
    }
    if(event.type==="road-blocked"){
      event.edgeIds.forEach(id=>this.blocked.add(id));
      for(const a of this.actors)if(a.spec.kind==="vehicle")a.plannedEdge=undefined;
      this.recomputeSustainableRoutes();
      for(const a of this.actors) if(a.spec.kind==="vehicle" && this.blocked.has(a.edgeId))
        this.talk(a,"blocked");
    } else if(event.type==="road-cleared"){
      event.edgeIds.forEach(id=>this.blocked.delete(id));
      for(const a of this.actors)if(a.spec.kind==="vehicle")a.plannedEdge=undefined;
      this.recomputeSustainableRoutes();
    } else {
      const severity=Math.max(0,Math.min(1,event.severity??0.8));
      for(const a of this.actors){
        if(distanceXZ(a.pos,event.position)>event.radius) continue;
        a.reaction=Math.max(a.reaction,severity);
        const collapse=event.type==="collapse";
        const dust=event.type==="dust";
        if(a.spec.kind!=="pedestrian" || !a.dangerPoint || this.clock>=(a.dangerUntil??0) || (collapse&&!a.lastDangerCallout))
          a.reactionTime=Math.max(a.reactionTime,collapse?.12:dust?.2:.45);
        a.flightTime=Math.max(a.flightTime,collapse?7:dust?2.2:3.5);
        if(a.spec.kind==="pedestrian"){
          // A real collapse outranks a smaller dust event; do not cancel the
          // existing escape direction when another dust puff appears.
          if(collapse||!a.dangerPoint||this.clock>=(a.dangerUntil??0)){
            a.dangerPoint=event.position;
            a.dangerUntil=this.clock+(collapse?9:dust?3:5);
          }
          a.interactionUntil=0;
          if(collapse&&!a.lastDangerCallout){a.callout=undefined;a.calloutUntil=0;a.lastCalloutAt=-100;a.lastDangerCallout=true;}
        }
        if(a.spec.kind==="pedestrian"){
          a.state="reacting";
          // Flee only along existing walking graph. Turn back when facing the impact.
          const edge=this.edges.get(a.edgeId)!;
          if(edge.kind==="sidewalk" && this.edges.has(a.edgeId.endsWith(":+")
             ?a.edgeId.slice(0,-1)+"-" :a.edgeId.endsWith(":-")
             ?a.edgeId.slice(0,-1)+"+" :"__none__")){
            const forward=atDistance(edge.points,Math.min(this.lengths.get(edge.id)!,a.progress+.25)).position;
            if(distanceXZ(forward,event.position)<distanceXZ(a.pos,event.position))
              this.reversePedestrian(a);
          }
        } else {
          a.state="stopped";
        }
        if(event.type!=="dust"||!a.lastDangerCallout||this.clock>=(a.dangerUntil??0))this.talk(a,event.type,event.id);
      }
    }
    this.listeners.forEach(listener=>listener(event));
  }
  private talk(a:Internal,topic:keyof typeof messages,eventId?:string){
    const cooldown=topic==="dust"?4.0:topic==="collapse"?2.5:7.5;
    if(this.clock-a.lastCalloutAt<cooldown) return;
    const lines=messages[topic];
    const salt=eventId??`${Math.floor(this.clock/4)}`;
    a.callout=lines[Math.floor(stableUnit(`${a.spec.id}:${topic}:${salt}`)*lines.length)];
    a.calloutUntil=this.clock+2.9;
    a.lastCalloutAt=this.clock;
  }
  private reversePedestrian(a:Internal):boolean{
    if(a.spec.kind!=="pedestrian") return false;
    const reversed=a.edgeId.endsWith(":+")?a.edgeId.slice(0,-1)+"-":
      a.edgeId.endsWith(":-")?a.edgeId.slice(0,-1)+"+":null;
    if(!reversed || !this.edges.has(reversed)) return false;
    const len=this.lengths.get(a.edgeId)!;
    a.edgeId=reversed;
    a.progress=this.lengths.get(reversed)!-a.progress;
    a.heading=lerpAngle(a.heading,a.heading+Math.PI,0.8);
    return len>0;
  }
  private get activeActors():Internal[]{
    let p=0,v=0;
    return this.actors.filter(a=>a.spec.kind==="vehicle"
      ? v++<this.budget.maxVehicles : p++<this.budget.maxPedestrians);
  }
  getSnapshots():readonly AgentSnapshot[]{
    return this.activeActors.map(a=>({
      id:a.spec.id,kind:a.spec.kind,state:a.state,edgeId:a.edgeId,
      position:a.pos,heading:a.heading,speed:a.speed,
      animationPhase:a.phase,reaction:a.reaction,
      wheelAngle:a.wheelAngle,steeringAngle:a.steeringAngle,braking:a.braking,
      color:a.spec.color??(a.spec.kind==="vehicle"?"#bd795a":"#6c8178"),
      vehicleClass:a.spec.vehicleClass,
      callout:a.calloutUntil>this.clock?a.callout:undefined
    }));
  }
  getSnapshot(id:string):AgentSnapshot|undefined{return this.getSnapshots().find(a=>a.id===id);}
  /**
   * Simulation always uses global 30 Hz fixed steps. Render frames may run at
   * arbitrary cadence without freezing distant positions. Camera distance is
   * reserved for renderer pose LOD; it does NOT downsample movement.
   */
  tick(deltaSeconds:number, _camera:Point=[0,12,20]):void{
    if(!Number.isFinite(deltaSeconds)||deltaSeconds<=0)return;
    this.frameAccumulator=Math.min(FIXED_STEP*MAX_SUBSTEPS,
      this.frameAccumulator+Math.min(deltaSeconds,.25));
    let steps=0;
    while(this.frameAccumulator>=FIXED_STEP-1e-10 && steps<MAX_SUBSTEPS){
      this.previous=new Map(this.getSnapshots().map(a=>[a.id,a]));
      this.clock+=FIXED_STEP;
      const active=this.activeActors;
      // Fixed actor order makes priority independent of input spawn-array order.
      // Pedestrian occupancy is resolved before vehicles attempt admission;
      // wait age then stable IDs arbitrate simultaneous vehicle approaches.
      const scheduled=[...active].sort((a,b)=>{
        if(a.spec.kind!==b.spec.kind)return a.spec.kind==="pedestrian"?-1:1;
        if(a.spec.kind==="vehicle" && Math.abs(a.waitAge-b.waitAge)>1e-9)
          return b.waitAge-a.waitAge;
        return a.spec.id<b.spec.id?-1:a.spec.id>b.spec.id?1:0;
      });
      for(const actor of scheduled)this.step(actor,FIXED_STEP,active);
      this.frameAccumulator-=FIXED_STEP;
      steps++;
    }
  }
  /** The visual pose is one tick behind the sim; no extrapolated teleports. */
  getRenderSnapshots():readonly AgentSnapshot[]{
    const alpha=clamp(this.frameAccumulator/FIXED_STEP,0,1);
    return this.getSnapshots().map(current=>{
      const before=this.previous.get(current.id);
      if(!before)return current;
      const dx=distanceXZ(before.position,current.position);
      // Hazard re-seating and graph resets are authoritative, not trail blurs.
      if(dx>3)return current;
      return {...current,
        position:[
          before.position[0]+(current.position[0]-before.position[0])*alpha,
          before.position[1]+(current.position[1]-before.position[1])*alpha,
          before.position[2]+(current.position[2]-before.position[2])*alpha
        ],
        heading:lerpAngle(before.heading,current.heading,alpha),
        speed:before.speed+(current.speed-before.speed)*alpha,
        animationPhase:before.animationPhase+
          (current.animationPhase-before.animationPhase)*alpha,
        wheelAngle:(before.wheelAngle??0)+
          ((current.wheelAngle??0)-(before.wheelAngle??0))*alpha,
        steeringAngle:(before.steeringAngle??0)+
          ((current.steeringAngle??0)-(before.steeringAngle??0))*alpha
      };
    });
  }
  getRenderSnapshot(id:string):AgentSnapshot|undefined{
    return this.getRenderSnapshots().find(s=>s.id===id);
  }
  /** Cache every geometrically relevant junction without editing the road graph.
   * This also covers perpendicular mid-edge junctions without a turn connector. */
  private buildZoneProgress():void{
    this.zoneProgress.clear();
    for(const lane of this.graph.lanes){
      const entries:{id:string;progress:number}[]=[];
      for(const zone of this.graph.intersections){
        let cumulative=0,best=Infinity,bestProgress=0;
        for(let i=1;i<lane.points.length;i++){
          const p=lane.points[i-1],q=lane.points[i];
          const dx=q[0]-p[0],dz=q[2]-p[2],len=Math.hypot(dx,dz);
          if(len<1e-6)continue;
          const t=clamp(((zone.center[0]-p[0])*dx+(zone.center[2]-p[2])*dz)/(len*len),0,1);
          const d=Math.hypot(p[0]+t*dx-zone.center[0],p[2]+t*dz-zone.center[2]);
          if(d<best){best=d;bestProgress=cumulative+t*len;}
          cumulative+=len;
        }
        if(best<3.5)entries.push({id:zone.id,progress:bestProgress});
      }
      if(lane.intersectionId && !entries.some(z=>z.id===lane.intersectionId)){
        entries.push({id:lane.intersectionId,progress:this.lengths.get(lane.id)!*.5});
      }
      this.zoneProgress.set(lane.id,entries.sort((a,b)=>a.progress-b.progress));
    }
  }
  private approachingJunction(a:Internal):{id:string;progress:number}|undefined{
    const edge=this.edges.get(a.edgeId)!;
    if(edge.kind!=="lane")return undefined;
    const zones=this.zoneProgress.get(edge.id)??[];
    const next=zones.find(z=>z.progress-a.progress>.08 &&
      z.progress-a.progress<13);
    if(next)return next;
    const committed=this.chooseRoute(a);
    if(committed?.kind==="lane"&&committed.intersectionId &&
      this.lengths.get(edge.id)!-a.progress<13)
      return {id:committed.intersectionId,progress:this.lengths.get(edge.id)!};
    return undefined;
  }
  /** Do not block the junction if the chosen outbound lane cannot fit this body.
   * A short Bézier connector is NOT a vehicle-sized queue storage lane. */
  private canExitJunction(a:Internal,actors:readonly Internal[]):boolean{
    let next=this.chooseRoute(a);
    if(!next||next.kind!=="lane")return true;
    // The committed connector has one explicit downstream destination.
    if(next.intersectionId){
      const outbound=next.next.map(id=>this.edges.get(id)).find(
        (e):e is PathEdge=>e!==undefined && e.kind==="lane");
      if(outbound)next=outbound;
    }
    const d=dimensionsFor(a.spec.vehicleClass);
    const clearance=d.length+1.2;
    for(const b of actors){
      if(b===a||b.spec.kind!=="vehicle")continue;
      if(b.edgeId===next.id&&b.progress<clearance)return false;
    }
    return true;
  }
  private junctionEntry(a:Internal,actors:readonly Internal[]):{stopAt?:number}{
    const zone=this.approachingJunction(a);
    if(!zone)return {};
    if(a.ownedJunction===zone.id)return {};
    // A vehicle can own at most one junction. Never overwrite its claim:
    // that would leak an old reservation forever and permanently jam traffic.
    if(a.ownedJunction){
      this.releaseJunction(a);
      if(a.ownedJunction){
        const d=dimensionsFor(a.spec.vehicleClass);
        return {stopAt:Math.max(0,zone.progress-d.length*.5-4.5)};
      }
    }
    const owner=this.junctionClaims.get(zone.id);
    if((owner && owner!==a.spec.id) || !this.canExitJunction(a,actors)){
      const d=dimensionsFor(a.spec.vehicleClass);
      return {stopAt:Math.max(0,zone.progress-d.length*.5-4.5)};
    }
    this.junctionClaims.set(zone.id,a.spec.id);
    a.ownedJunction=zone.id;
    a.ownedEdgeId=a.edgeId;
    a.ownedProgress=zone.progress;
    return {};
  }
  private releaseJunction(a:Internal):void{
    if(!a.ownedJunction)return;
    const zone=this.graph.intersections.find(z=>z.id===a.ownedJunction);
    const d=dimensionsFor(a.spec.vehicleClass);
    const passed=a.ownedEdgeId!==a.edgeId ||
      a.progress>(a.ownedProgress??Infinity)+d.length*.5+1.0;
    if(passed && (!zone || distanceXZ(a.pos,zone.center)>d.length*.5+3.0)){
      if(this.junctionClaims.get(a.ownedJunction)===a.spec.id)
        this.junctionClaims.delete(a.ownedJunction);
      a.ownedJunction=undefined;a.ownedEdgeId=undefined;a.ownedProgress=undefined;
    }
  }
  /** Iteratively remove class-incompatible, closed and terminal branches. An
   * edge surviving the elimination can reach a directed cycle without snapping. */
  private recomputeSustainableRoutes():void{
    this.sustainable.clear();
    for(const vehicleClass of ["car","van","truck"] as const){
      const viable=new Set<string>();
      for(const edge of this.graph.lanes){
        if(this.blocked.has(edge.id) ||
          edge.widthM!==undefined &&
          edge.widthM<dimensionsFor(vehicleClass).width+.12 ||
          this.hazards.some(o=>edgeHitsObstacle(edge,o,.55)) ||
          this.graph.obstacles.some(o=>edgeHitsObstacle(edge,o,.55)))continue;
        viable.add(edge.id);
      }
      // Nodes with no viable successor are pruned; feeders to loops remain.
      for(let changed=true;changed;){
        changed=false;
        for(const id of [...viable]){
          const edge=this.edges.get(id)!;
          if(!edge.next.some(next=>viable.has(next))){
            viable.delete(id);changed=true;
          }
        }
      }
      this.sustainable.set(vehicleClass,viable);
    }
  }
  private routeOptions(a:Internal):PathEdge[]{
    const edge=this.edges.get(a.edgeId)!;
    const allowed=edge.next.map(id=>this.edges.get(id)).filter((e):e is PathEdge=>Boolean(e));
    return allowed.filter(e=>
      (e.kind!=="lane" || !e.widthM ||
        e.widthM>=dimensionsFor(a.spec.vehicleClass).width+.12) &&
      !this.blocked.has(e.id) &&
      !this.hazards.some(h=>edgeHitsObstacle(e,h,a.spec.kind==="vehicle"?.55:.23)) &&
      !this.graph.obstacles.some(o=>edgeHitsObstacle(e,o,a.spec.kind==="vehicle"?.55:.2)));
  }
  private chooseRoute(a:Internal):PathEdge|undefined{
    const options=this.routeOptions(a);
    if(!options.length){a.plannedEdge=undefined;return undefined;}
    if(a.spec.kind!=="vehicle")return undefined;
    const committed=options.find(e=>e.id===a.plannedEdge);
    // Deliberately hold a chosen manoeuvre while moving. A long stationary
    // approach may reconsider, but only before entering its connector.
    if(committed && (a.waitAge<3||this.clock<a.nextRouteReviewAt))return committed;
    const sustainable=this.sustainable.get(a.spec.vehicleClass??"car")!;
    const looping=options.filter(e=>sustainable.has(e.id));
    const pool=looping.length?looping:options;
    const original=this.edges.get(a.edgeId)!;
    const rank=(option:PathEdge):number=>{
      const after=option.next.length===1?this.edges.get(option.next[0]):undefined;
      const targets=new Set([option.id,after?.id].filter((id):id is string=>Boolean(id)));
      let occupancy=0;
      for(const b of this.actors){
        if(b===a||b.spec.kind!=="vehicle")continue;
        if(targets.has(b.edgeId)){
          occupancy+=(b.progress<12?2.5:0.7);
        }
      }
      const finalEdge=option.next.length===1?
        this.edges.get(option.next[0])??option:option;
      const road=(finalEdge as {roadId?:string}).roadId??finalEdge.id;
      const recentIndex=a.recentRoads.lastIndexOf(road);
      const revisit=recentIndex<0?0:Math.max(0,10-
        (a.recentRoads.length-1-recentIndex)*1.3);
      const longLane=option.next.length===1?this.lengths.get(finalEdge.id)??0:
        this.lengths.get(option.id)??0;
      // Stable, agent-dependent preference breaks ties without RNG.
      const straight=(option as {roadId?:string}).roadId===
        (original as {roadId?:string}).roadId;
      return occupancy + revisit*.9 + (straight?-.25:0) -
        Math.min(30,longLane)*.04 +
        stableUnit(`${a.spec.id}:${a.edgeId}:${option.id}`)*1.0;
    };
    // Rank each legal option once. Sorting compared the same occupancy-dependent
    // option repeatedly, re-scanning every actor without changing the decision.
    let chosen=pool[0], bestScore=rank(chosen);
    for(let i=1;i<pool.length;i++){
      const option=pool[i], score=rank(option);
      if(score<bestScore || (score===bestScore && option.id<chosen.id)){
        chosen=option;bestScore=score;
      }
    }
    a.plannedEdge=chosen.id;
    a.nextRouteReviewAt=this.clock+1.5;
    return chosen;
  }
  private advance(a:Internal):boolean{
    const edge=this.edges.get(a.edgeId)!;
    if(a.spec.kind==="vehicle"){
      const chosen=this.chooseRoute(a);
      if(!chosen)return false;
      a.edgeId=chosen.id;a.progress=0;a.plannedEdge=undefined;
      a.switchCount++;
      if(chosen.kind==="lane"&&!chosen.intersectionId){
        a.recentRoads.push(chosen.roadId);
        if(a.recentRoads.length>14)a.recentRoads.shift();
      }
      return true;
    }
    const options=this.routeOptions(a);
    if(!options.length)return false;
    const straight=options.filter(e=>e.kind===edge.kind &&
      ((e as {roadId?:string}).roadId===(edge as {roadId?:string}).roadId ||
       a.spec.kind==="pedestrian" && e.kind==="sidewalk"));
    const turnChance=stableUnit(`${a.spec.id}:${a.switchCount++}`);
    const pool=straight.length && turnChance<0.75?straight:options;
    let chosen=pool[Math.floor(stableUnit(`${a.spec.id}:route:${a.switchCount}`)*pool.length)];
    if(a.dangerPoint&&this.clock<(a.dangerUntil??0)){
      let best=-Infinity;
      for(const option of options){
        const probe=atDistance(option.points,Math.min(4,this.lengths.get(option.id)??0)).position;
        const score=distanceXZ(probe,a.dangerPoint);
        if(score>best){best=score;chosen=option;}
      }
    }
    a.edgeId=chosen.id;a.progress=0;
    return true;
  }
  private safeVehicleSpeed(a:Internal,actors:readonly Internal[], edge:PathEdge):number{
    if(edge.kind!=="lane")return a.desiredSpeed;
    const self=dimensionsFor(a.spec.vehicleClass);
    let speed=a.desiredSpeed;
    // A legacy spawn on a narrow lane may exit along it, but cannot ENTER
    // another class-incompatible lane.
    const next=this.chooseRoute(a);
    for(const b of actors){
      if(b===a||b.spec.kind!=="vehicle")continue;
      let separation=Infinity;
      if(b.edgeId===a.edgeId&&b.progress>a.progress)
        separation=b.progress-a.progress;
      else if(next && next.id===b.edgeId)
        separation=this.lengths.get(a.edgeId)!-a.progress+b.progress;
      if(!Number.isFinite(separation))continue;
      const minimum=followingGap(dimensionsFor(b.spec.vehicleClass).length,
        self.length,a.speed);
      speed=Math.min(speed,brakingSpeed(separation-minimum,VEHICLE_DECELERATION));
    }
    // Pedestrians already on marked crossings have priority. The lookahead
    // segment is identical for every crossing pedestrian in this tick.
    let crossingSegment:readonly [Point,Point]|undefined;
    for(const b of actors){
      if(b.spec.kind!=="pedestrian"||this.edges.get(b.edgeId)?.kind!=="crossing")continue;
      if(!crossingSegment)crossingSegment=[
        atDistance(edge.points,a.progress).position,
        atDistance(edge.points,Math.min(this.lengths.get(edge.id)!,a.progress+9)).position
      ];
      const intersectionDistance=pointSegmentDistance(b.pos,crossingSegment[0],crossingSegment[1]);
      if(intersectionDistance>2.2)continue;
      const along=distanceXZ(a.pos,b.pos);
      const clearance=Math.max(0,along-self.length*.5-1.7);
      if(along<10) speed=Math.min(speed,brakingSpeed(clearance,VEHICLE_DECELERATION));
    }
    return speed;
  }
  private blockedFor(a:Internal,from:Point,to:Point,others:readonly Internal[],
    nextHeading=a.heading):boolean{
    const margin=a.spec.kind==="vehicle"?.7:.25;
    if(this.blocked.has(a.edgeId))return true;
    if(this.graph.obstacles.some(o=>segmentHitsObstacle(from,to,o,margin)))return true;
    if(this.hazards.some(o=>segmentHitsObstacle(from,to,o,margin)))return true;
    const isCar=a.spec.kind==="vehicle";
    for(const b of others){
      if(a===b)continue;
      if(isCar && b.spec.kind==="pedestrian" &&
        this.edges.get(b.edgeId)?.kind==="crossing" &&
        b.progress>.25 && distanceXZ(to,b.pos)<4.1) return true;
      if(isCar && b.spec.kind==="vehicle"){
        const selfD=dimensionsFor(a.spec.vehicleClass);
        const otherD=dimensionsFor(b.spec.vehicleClass);
        const maximumRange=(Math.hypot(selfD.length,selfD.width)+
          Math.hypot(otherD.length,otherD.width))*.5+.24;
        const dx=to[0]-b.pos[0],dz=to[2]-b.pos[2];
        const fromDx=from[0]-b.pos[0],fromDz=from[2]-b.pos[2];
        const rangeSquared=maximumRange*maximumRange;
        if(dx*dx+dz*dz>rangeSquared &&
          fromDx*fromDx+fromDz*fromDz>rangeSquared)continue;
        const now={position:from,heading:a.heading,vehicleClass:a.spec.vehicleClass};
        const proposal={position:to,heading:nextHeading,vehicleClass:a.spec.vehicleClass};
        const other={position:b.pos,heading:b.heading,vehicleClass:b.spec.vehicleClass};
        const oldDepth=footprintPenetration(now,other);
        const newDepth=footprintPenetration(proposal,other);
        // Legacy spawns can begin overlapped. Allow strictly separating motion
        // but NEVER let previously separate bodies penetrate one another.
        if(newDepth>.04 && (oldDepth<=.04 || newDepth>oldDepth+.001))return true;
        if(oldDepth<=.04 && sweptFootprintPenetration(now,proposal,other,other)>.07)return true;
      }
      // Pedestrians at the kerb wait for a close moving vehicle, but once
      // committed to a zebra crossing they own priority and cars brake.
      if(!isCar && b.spec.kind==="vehicle" &&
        this.edges.get(a.edgeId)?.kind==="crossing" && a.progress<=.25 &&
        distanceXZ(to,b.pos)<4.4 && b.speed>0.3) return true;
      if(!isCar && b.spec.kind==="pedestrian" && a.edgeId===b.edgeId &&
        b.progress>=a.progress && distanceXZ(to,b.pos)<.62) return true;
    }
    return false;
  }
  private step(a:Internal,dt:number,actors:readonly Internal[]){
    if(a.calloutUntil<=this.clock)a.callout=undefined;
    if(a.dangerPoint&&this.clock>=(a.dangerUntil??0)){a.dangerPoint=undefined;a.lastDangerCallout=false;}
    a.reaction=Math.max(0,a.reaction-dt*.32);
    // Clock-driven idle/head motion continues even when no navigation movement.
    if(a.spec.kind==="pedestrian" && a.speed<.08)a.phase+=dt*.35;
    if(a.reactionTime>0){
      a.reactionTime=Math.max(0,a.reactionTime-dt);
      a.speed=approach(a.speed,0,dt*(a.spec.kind==="vehicle"?7:5));
      a.braking=a.spec.kind==="vehicle";
      a.state=a.spec.kind==="pedestrian"?"reacting":"stopped";
      return;
    }
    if(a.flightTime>0){
      a.flightTime=Math.max(0,a.flightTime-dt);
      a.state=a.spec.kind==="pedestrian"?"fleeing":"rerouting";
    }else if(a.reaction>.04&&a.spec.kind==="pedestrian")a.state="returning";

    const isVehicle=a.spec.kind==="vehicle";
    const current=this.edges.get(a.edgeId)!;
    if(isVehicle && !a.ownedJunction && a.waitAge>3 &&
       a.progress>1.1 && this.clock-a.lastBackoffAt>16){
      const zone=this.approachingJunction(a);
      const owner=zone?this.junctionClaims.get(zone.id):undefined;
      const leader=owner?actors.find(b=>b.spec.id===owner):undefined;
      const ahead=actors.find(b=>b!==a && b.spec.kind==="vehicle" &&
        b.edgeId===a.edgeId && b.progress>a.progress &&
        b.progress-a.progress<dimensionsFor(a.spec.vehicleClass).length+2.5 &&
        b.backoffLeft>0);
      const old=leader?distanceXZ(a.pos,leader.pos):Infinity;
      const retreat=atDistance(current.points,Math.max(.3,a.progress-.15)).position;
      const separates=leader && distanceXZ(retreat,leader.pos)>old+.025 &&
        old<dimensionsFor(a.spec.vehicleClass).length+
          dimensionsFor(leader.spec.vehicleClass).length*.5+1.2;
      if((separates && leader.waitAge>2)||ahead){
        a.backoffLeft=Math.min(3.5,Math.max(0,a.progress-.3));
        a.lastBackoffAt=this.clock;
      }
    }
    if(isVehicle && a.backoffLeft>0){
      // Physical yielding uses only the current lane and small reverse steps.
      const travel=Math.min(1.1*dt,a.backoffLeft,Math.max(0,a.progress-.3));
      const target=atDistance(current.points,a.progress-travel).position;
      if(travel>.0001&&!this.blockedFor(a,a.pos,target,actors)){
        a.progress-=travel;a.pos=target;a.backoffLeft-=travel;
        a.wheelAngle-=travel/dimensionsFor(a.spec.vehicleClass).wheelRadius;
        a.speed=travel/dt;a.state="rerouting";a.braking=false;
      }else if(travel<.0001)a.backoffLeft=0;
      if(a.backoffLeft<.01){a.backoffLeft=0;a.yieldUntil=this.clock+4.0;}
      return;
    }
    if(isVehicle && a.yieldUntil>this.clock){
      a.speed=0;a.state="queueing";a.braking=true;
      return;
    }
    const length=this.lengths.get(a.edgeId)!;
    if(isVehicle && a.backedMeters>0){
      // Recovery is never an instantaneous relocation: reverse a few metres,
      // then remain parked until a valid route opens at this intersection.
      if(this.routeOptions(a).length===0){
        if(a.backedMeters<3.8){
          const travel=Math.min(1.15*dt,3.8-a.backedMeters,Math.max(0,a.progress-.2));
          a.progress-=travel;a.backedMeters+=travel;
          a.pos=atDistance(current.points,a.progress).position;
          a.wheelAngle-=travel/dimensionsFor(a.spec.vehicleClass).wheelRadius;
          a.speed=travel/dt;a.state="rerouting";a.braking=false;
        }else{a.speed=0;a.state="rerouting";a.braking=true;}
        return;
      }
      a.backedMeters=0;
    }
    if(a.progress>=length-.035){
      if(!this.advance(a)){
        a.speed=0;
        a.braking=isVehicle;
        a.stoppedTime+=dt;
        if(isVehicle){
          // Dead-end recovery is physical reversing along THIS edge, not a
          // teleport to an unrelated free lane. The vehicle remains visible.
          if(a.stoppedTime>1.3&&a.backedMeters<3.8&&a.progress>1.0 &&
             !this.blocked.has(a.edgeId)){
            const travel=Math.min(1.15*dt,3.8-a.backedMeters,a.progress-.2);
            a.progress-=travel;
            a.backedMeters+=travel;
            a.pos=atDistance(current.points,a.progress).position;
            a.wheelAngle-=travel/dimensionsFor(a.spec.vehicleClass).wheelRadius;
            a.speed=travel/dt;
            a.state="rerouting";
          }else a.state="queueing";
        }else if(this.reversePedestrian(a))a.state="walking";
        else a.state="waiting";
        return;
      }
      a.backedMeters=0;
      a.stoppedTime=0;
    }

    const path=this.edges.get(a.edgeId)!;
    const len=this.lengths.get(a.edgeId)!;
    if(!isVehicle && a.flightTime===0 && a.reaction<.04){
      if(this.clock<a.interactionUntil){
        a.speed=0;a.state="waiting";return;
      }
      if(this.clock>=a.nextInteraction&&
        this.graph.pointsOfInterest?.some(p=>distanceXZ(p.position,a.pos)<1.6)){
        a.interactionUntil=this.clock+.6+stableUnit(a.spec.id+":dwell")*.8;
        a.nextInteraction=this.clock+14+stableUnit(a.spec.id+":next")*9;
        a.speed=0;a.state="waiting";return;
      }
    }
    const crossing=path.kind==="crossing";
    const flee=a.flightTime>0&&!isVehicle;
    let goal=isVehicle?Math.min(a.desiredSpeed,path.kind==="lane"?path.speedLimit:4):
      flee?Math.min(2.3,a.desiredSpeed*1.75):a.desiredSpeed;
    let junctionStop:number|undefined;
    if(isVehicle){
      const admission=this.junctionEntry(a,actors);
      junctionStop=admission.stopAt;
      goal=Math.min(goal,this.safeVehicleSpeed(a,actors,path));
      if(junctionStop!==undefined){
        goal=Math.min(goal,brakingSpeed(junctionStop-a.progress,VEHICLE_DECELERATION));
      }
      const preview=atDistance(path.points,Math.min(len,a.progress+1.7));
      const here=atDistance(path.points,a.progress);
      const curvature=Math.abs(Math.atan2(Math.sin(preview.heading-here.heading),
        Math.cos(preview.heading-here.heading)));
      if(curvature>.25)goal=Math.min(goal,Math.max(1.7,3.4-curvature*1.1));
    }
    if(this.blocked.has(a.edgeId))goal=0;
    const acceleration=isVehicle?2.2:1.5,deceleration=isVehicle?VEHICLE_DECELERATION:4.0;
    const nextSpeed=approach(a.speed,goal,dt*(goal<a.speed?deceleration:acceleration));
    const attempted=Math.min(len,junctionStop===undefined?Infinity:
      Math.max(a.progress,junctionStop),a.progress+Math.max(0,nextSpeed)*dt);
    const next=atDistance(path.points,attempted);
    const lookAhead=clamp(.7+nextSpeed*.22,.7,2.4);
    const tangent=atDistance(path.points,Math.min(len,attempted+lookAhead));
    const difference=Math.atan2(Math.sin(tangent.heading-a.heading),
      Math.cos(tangent.heading-a.heading));
    const blend=expDamping(isVehicle?5.8:11,dt);
    const predictedHeading=a.heading+clamp(difference*blend,-(isVehicle?1.25:3.4)*dt,
      (isVehicle?1.25:3.4)*dt);
    const blocked=this.blocked.has(a.edgeId) ||
      this.blockedFor(a,a.pos,next.position,actors,predictedHeading);
    if(blocked){
      a.speed=approach(a.speed,0,dt*deceleration);
      a.braking=isVehicle;
      a.stoppedTime+=dt;a.idleTime+=dt;
      if(isVehicle){
        a.waitAge+=dt;
        if(a.waitAge>5 && !a.ownedJunction && a.progress>1.2 &&
          this.clock-a.lastBackoffAt>24){
          const conflict=actors.some(b=>b!==a&&b.spec.kind==="vehicle"&&
            footprintPenetration(
              {position:next.position,heading:predictedHeading,vehicleClass:a.spec.vehicleClass},
              {position:b.pos,heading:b.heading,vehicleClass:b.spec.vehicleClass})>.05);
          if(conflict){
            a.backoffLeft=Math.min(3,Math.max(0,a.progress-.3));
            a.lastBackoffAt=this.clock;
          }
        }
        a.state=a.stoppedTime>1.2?"rerouting":"queueing";
        if(a.idleTime>3)this.talk(a,"blocked");
      }else{
        a.state=a.stoppedTime>1?"avoiding":"waiting";
        if(a.stoppedTime>2&&path.kind==="sidewalk"){
          this.reversePedestrian(a);a.stoppedTime=0;
        }
        if(a.idleTime>5)this.talk(a,"waiting");
      }
      return;
    }
    const beforeProgress=a.progress;
    a.speed=nextSpeed;
    a.progress=attempted;
    const transform=atDistance(path.points,a.progress);
    a.pos=transform.position;
    // Unwrapped, angular-velocity bounded heading prevents corner snaps.
    a.heading=predictedHeading;
    if(isVehicle){
      const d=dimensionsFor(a.spec.vehicleClass);
      a.wheelAngle+=(a.progress-beforeProgress)/d.wheelRadius;
      const steer=steeringForCurvature(difference,lookAhead,d.wheelbase);
      a.steeringAngle=approach(a.steeringAngle,steer,dt*1.5);
      a.braking=goal<a.speed+.1 && (goal<a.desiredSpeed-.2 || a.stoppedTime>.01);
    }else a.phase+=dt*(.35+a.speed*7.4);
    a.stoppedTime=0;a.idleTime=0;
    if(isVehicle){
      if(attempted-beforeProgress<.002){
        a.waitAge+=dt;a.stoppedTime+=dt;
        a.state="queueing";
      }else{
        a.waitAge=Math.max(0,a.waitAge-dt*.8);
        this.releaseJunction(a);
      }
    }
    a.state=isVehicle?"driving":crossing?"crossing":
      a.flightTime>0?"fleeing":a.reaction>.04?"returning":"walking";
  }
  dispose():void {
    this.listeners.clear();this.actors=[];this.hazards=[];
    this.blocked.clear();this.previous.clear();this.junctionClaims.clear();
  }
}
export function createAgentsController(graph:RoadGraph,specs:readonly AgentSpec[],quality:GraphicsBudget="medium"){
  return new AgentsController(graph,specs,quality);
}
