import { M3_ROAD_GRAPH } from "../city/roadGraph";
import { M3_PEDESTRIAN_NAV_GRAPH } from "../city/navigation";
import { curvedConnector, stableUnit } from "./geometry";
import type { RoadGraph, LanePath, WalkPath, AgentSpec, Point } from './types';

/** Replace only this adapter when city team's world-coordinate contract changes.
 * Baseline M3-D uses metres, +Y up, ordered directed lane and walk arcs.
 */
export function organicAgents(): {graph: RoadGraph; agents: AgentSpec[]} {
  const lanes: LanePath[] = M3_ROAD_GRAPH.lanes.map(l => ({
    id:l.id,kind:'lane',roadId:l.edgeId,
    points:l.centerline,speedLimit:l.maxSpeedMps,widthM:l.widthM,next:[]
  }));
  const laneById=new Map(lanes.map(l=>[l.id,l]));
  for(const incoming of M3_ROAD_GRAPH.lanes) {
    const edge=laneById.get(incoming.id)!;
    const options: string[]=[];
    for(const outgoing of M3_ROAD_GRAPH.lanes.filter(l =>
      l.from===incoming.to && l.edgeId!==incoming.edgeId)) {
      const id=`turn:${incoming.id}:${outgoing.id}`;
      const a=incoming.centerline, b=outgoing.centerline;
      const from=a[a.length-1] as Point,to=b[0] as Point;
      const derivative=(first:Point,second:Point):Point =>
        [second[0]-first[0],second[1]-first[1],second[2]-first[2]];
      const points=curvedConnector(from,derivative(a[a.length-2],from),
        to,derivative(to,b[1]),10);
      lanes.push({id,kind:'lane',roadId:incoming.to,intersectionId:incoming.to,
        speedLimit:3.1,widthM:Math.min(incoming.widthM,outgoing.widthM),
        points,next:[outgoing.id]});
      options.push(id);
    }
    edge.next=options;
  }
  const walks: WalkPath[] = M3_PEDESTRIAN_NAV_GRAPH.arcs.map(a=>({
    id:a.id, kind:a.kind==='crosswalk'?'crossing':'sidewalk',
    width:1.6,points:a.centerline,
    next:M3_PEDESTRIAN_NAV_GRAPH.arcs.filter(b=>b.from===a.to && b.to!==a.from)
      .map(b=>b.id)
  }));
  const graph:RoadGraph={
    coordinateSystem:'three-world-xz',
    lanes,
    sidewalks:walks.filter(w=>w.kind==='sidewalk'),
    crossings:walks.filter(w=>w.kind==='crossing'),
    intersections:M3_ROAD_GRAPH.nodes.map(n=>({id:n.id,center:n.position})),
    obstacles:[]
  };
  const VEHICLE_COLORS = [
    "#3a5068", // slate navy
    "#b84d3b", // rust red
    "#bd824c", // warm amber ochre
    "#43584e", // industrial pine
    "#525756", // graphite gray
    "#c5baa2", // warm sand / beige
    "#825c4b", // burnt copper
    "#45636a", // teal blue
    "#7d7162", // warm taupe
  ];
  const spawns=M3_ROAD_GRAPH.lanes.filter(l=>l.widthM>=2.05).slice(0,18);
  const agents:AgentSpec[]=[
    ...spawns.map((l,i)=>{
      const r=stableUnit(`${l.id}:vehicle`);
      const vehicleClass=l.widthM>=2.65 && r>.88?'truck' as const:
        l.widthM>=2.3 && r>.67?'van' as const:'car' as const;
      const color = VEHICLE_COLORS[i % VEHICLE_COLORS.length];
      return {id:`traffic-${i}`,kind:'vehicle' as const,edgeId:l.id,vehicleClass,
        speed:vehicleClass==='truck'?3.4:vehicleClass==='van'?4.0:4.7,
        color,
        progress:Math.min(2.5,l.centerline.length*.11)};
    }),
    ...walks.filter(w=>w.kind==='sidewalk').slice(0,36).map((w,i)=>({
      id:`walker-${i}`,kind:'pedestrian' as const,edgeId:w.id,
      speed:.95+stableUnit(w.id)*.55
    }))
  ];
  return {graph,agents};
}
