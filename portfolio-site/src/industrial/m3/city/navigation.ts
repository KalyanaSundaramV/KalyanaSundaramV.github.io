/**
 * Agent-facing directed routing adapters. Graph vertices use existing world
 * nodes and walk portals; algorithms perform no Three/Rapier work.
 */
import {
  M3_ROAD_GRAPH, type DistrictRoadGraph, type XYZ,
} from "./roadGraph";

export type NavigationArc={
  id:string;from:string;to:string;centerline:XYZ[];
  lengthM:number;speedMps:number;kind:string;
};
export type NavigationGraph={
  nodes:{id:string;position:XYZ}[];arcs:NavigationArc[];
  adjacency:Record<string,string[]>;
};
function length(points:readonly XYZ[]):number{
  return points.slice(1).reduce((sum,p,i)=>sum+
    Math.hypot(p[0]-points[i][0],p[2]-points[i][2]),0);
}
function pack(nodes:NavigationGraph["nodes"],arcs:NavigationArc[]):NavigationGraph{
  const adjacency:Record<string,string[]>={};
  for(const node of nodes)adjacency[node.id]=[];
  for(const arc of arcs)(adjacency[arc.from]??=[]).push(arc.id);
  return {nodes,arcs,adjacency};
}
export function createVehicleNavigation(graph:DistrictRoadGraph=M3_ROAD_GRAPH):NavigationGraph{
  return pack(graph.nodes.map(n=>({id:n.id,position:n.position})),
    graph.lanes.map(l=>({id:l.id,from:l.from,to:l.to,centerline:l.centerline,
      lengthM:length(l.centerline),speedMps:l.maxSpeedMps,kind:"lane"})));
}
export function createPedestrianNavigation(graph:DistrictRoadGraph=M3_ROAD_GRAPH):NavigationGraph{
  return pack(graph.pedestrianNodes.map(n=>({id:n.id,position:n.position})),
    graph.sidewalkPaths.flatMap(path=>([
      {id:`walk-forward:${path.id}`,from:path.from,to:path.to,
        centerline:path.centerline,lengthM:length(path.centerline),
        speedMps:1.3,kind:path.kind},
      {id:`walk-reverse:${path.id}`,from:path.to,to:path.from,
        centerline:[...path.centerline].reverse(),lengthM:length(path.centerline),
        speedMps:1.3,kind:path.kind},
    ])));
}
export const M3_VEHICLE_NAV_GRAPH=createVehicleNavigation();
export const M3_PEDESTRIAN_NAV_GRAPH=createPedestrianNavigation();

/** Dijkstra by travel time: returns directed arcs, not just a list of node IDs. */
export function shortestRoute(nav:NavigationGraph,origin:string,destination:string):NavigationArc[]|null{
  if(!nav.adjacency[origin]||!nav.adjacency[destination])return null;
  if(origin===destination)return [];
  const distance=new Map<string,number>([[origin,0]]);
  const previous=new Map<string,NavigationArc>();
  const remaining=new Set(nav.nodes.map(n=>n.id));
  const arcById=new Map(nav.arcs.map(a=>[a.id,a]));
  while(remaining.size){
    let current:string|undefined;let best=Infinity;
    for(const node of remaining) {
      const value=distance.get(node)??Infinity;
      if(value<best){current=node;best=value;}
    }
    if(!current||current===destination)break;
    remaining.delete(current);
    for(const id of nav.adjacency[current]??[]){
      const edge=arcById.get(id)!;
      const tentative=best+edge.lengthM/Math.max(.2,edge.speedMps);
      if(tentative<(distance.get(edge.to)??Infinity)){
        distance.set(edge.to,tentative);previous.set(edge.to,edge);
      }
    }
  }
  if(!previous.has(destination))return null;
  const result:NavigationArc[]=[];let cursor=destination;
  while(cursor!==origin){
    const edge=previous.get(cursor);if(!edge)return null;
    result.push(edge);cursor=edge.from;
  }
  return result.reverse();
}
