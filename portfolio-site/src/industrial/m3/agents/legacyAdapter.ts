/**
 * Replaceable adapter for V4_M2_10's industrial surface/prop model.
 * No changes to the procedural city generator are required.
 */
import { curvedConnector, distanceXZ, edgeHitsObstacle, edgeLength, stableUnit } from "./geometry";
import type { AgentSpec, Intersection, LanePath, Obstacle, Point, RoadGraph, WalkPath } from "./types";

export interface LegacySurface {
  id: string;
  kind: string;
  position: readonly [number, number, number];
  scale: readonly [number, number, number];
  rotation: number;
}
export interface LegacyProp {
  id: string;
  kind: string;
  position: readonly [number, number, number];
  scale: readonly [number, number, number];
  rotation?: number;
  color: string;
  path?: { axis: "x" | "z"; distance: number; speed: number; direction: 1 | -1 };
}
export interface LegacyWorldInput {
  surfaces: readonly LegacySurface[];
  props: readonly LegacyProp[];
  heroFootprint?: { minX: number; maxX: number; minZ: number; maxZ: number };
}
export interface AdaptedAgents {
  graph: RoadGraph;
  agents: AgentSpec[];
}
type Road = LegacySurface & { axis: "x" | "z" };
type LaneMeta = { id: string; road: Road; dir: 1 | -1; startNode: string; endNode: string };
const key = (x: number, z: number) => `${x.toFixed(3)}:${z.toFixed(3)}`;
const coords = (road: Road, value: number): Point =>
  road.axis === "x" ? [value, 0.14, road.position[2]] : [road.position[0], 0.14, value];
function laneAt(road: Road, value: number, dir: 1 | -1): Point {
  const center = coords(road, value);
  const half = (road.axis === "x" ? road.scale[2] : road.scale[0]) / 4;
  // Travel on the right: (+X => -Z), (+Z => +X).
  return road.axis === "x"
    ? [center[0], center[1], center[2] - dir * half]
    : [center[0] + dir * half, center[1], center[2]];
}
function extent(road: Road): [number, number] {
  const v = road.axis === "x" ? road.position[0] : road.position[2];
  const len = road.axis === "x" ? road.scale[0] : road.scale[2];
  return [v-len/2, v+len/2];
}
function meets(horizontal: Road, vertical: Road): boolean {
  const [ha,hb] = extent(horizontal), [va,vb] = extent(vertical);
  return vertical.position[0] > ha+0.1 && vertical.position[0] < hb-0.1 &&
    horizontal.position[2] > va+0.1 && horizontal.position[2] < vb-0.1;
}
function uniqueSorted(numbers: number[]) {
  return [...new Set(numbers.map(n => Math.round(n * 1000) / 1000))].sort((a,b)=>a-b);
}
function toBox(prop: LegacyProp): Obstacle {
  const theta = prop.rotation ?? 0;
  const halfX = (Math.abs(Math.cos(theta))*prop.scale[0] +
    Math.abs(Math.sin(theta))*prop.scale[2])/2;
  const halfZ = (Math.abs(Math.sin(theta))*prop.scale[0] +
    Math.abs(Math.cos(theta))*prop.scale[2])/2;
  return { id: prop.id, kind: "building",
    minX: prop.position[0]-halfX, maxX: prop.position[0]+halfX,
    minZ: prop.position[2]-halfZ, maxZ: prop.position[2]+halfZ };
}
/** Uses only actual asphalt and constructed pavement; no arbitrary off-road navigation. */
export function adaptLegacyIndustrialWorld(input: LegacyWorldInput): AdaptedAgents {
  const roads: Road[] = input.surfaces.filter(s=>s.kind==="road" &&
    Math.abs(s.rotation) < 0.001).map(s=>({...s,axis:s.scale[0]>=s.scale[2]?"x":"z"}));
  const horizontal=roads.filter(r=>r.axis==="x"), vertical=roads.filter(r=>r.axis==="z");
  const intersections: Intersection[] = [];
  for (const h of horizontal) for (const v of vertical) {
    if (meets(h,v)) intersections.push({
      id: `junction:${h.id}:${v.id}`,
      center: [v.position[0],0.14,h.position[2]]
    });
  }
  const lanes: LanePath[] = [];
  const metadata: LaneMeta[] = [];
  for (const road of roads) {
    const [min,max] = extent(road);
    const junctions = intersections
      .filter(i => road.axis==="x"
        ? Math.abs(i.center[2]-road.position[2])<0.1
        : Math.abs(i.center[0]-road.position[0])<0.1)
      .map(i=>road.axis==="x"?i.center[0]:i.center[2]);
    const stops = uniqueSorted([min,...junctions,max]);
    for (const dir of [1,-1] as const) {
      const nodes=dir===1?stops:[...stops].reverse();
      for (let j=0;j<nodes.length-1;j++) {
        if (Math.abs(nodes[j+1]-nodes[j])<0.25) continue;
        const id=`lane:${road.id}:${dir}:${j}`;
        const start=laneAt(road,nodes[j],dir), end=laneAt(road,nodes[j+1],dir);
        lanes.push({id,kind:"lane",roadId:road.id,points:[start,end],next:[],
          speedLimit:road.scale[0]>50 || road.scale[2]>50?6.2:4.8});
        metadata.push({id,road,dir,startNode:key(...[...(road.axis==="x"?[nodes[j],road.position[2]]:[road.position[0],nodes[j]])] as [number,number]),
          endNode:key(...[...(road.axis==="x"?[nodes[j+1],road.position[2]]:[road.position[0],nodes[j+1]])] as [number,number])});
      }
    }
  }
  const byId = new Map(lanes.map(l=>[l.id,l]));
  const byStart = new Map<string,LaneMeta[]>();
  for (const meta of metadata) {
    const arr=byStart.get(meta.startNode)??[];
    arr.push(meta); byStart.set(meta.startNode,arr);
  }
  for (const meta of metadata) {
    const current=byId.get(meta.id)!;
    const choices=(byStart.get(meta.endNode)??[])
      .filter(target=>target.road.id!==meta.road.id || target.dir===meta.dir)
      .filter(target=>target.id!==meta.id);
    for (const target of choices) {
      if (target.road.id===meta.road.id) {
        (current.next as string[]).push(target.id);
      } else {
        // Tangent-matched curve keeps wheel heading smooth through corners.
        const goal=byId.get(target.id)!;
        const start=current.points[current.points.length-1], end=goal.points[0];
        const prev=current.points[current.points.length-2], following=goal.points[1];
        const inbound:Point=[start[0]-prev[0],start[1]-prev[1],start[2]-prev[2]];
        const outbound:Point=[following[0]-end[0],following[1]-end[1],following[2]-end[2]];
        const points=curvedConnector(start,inbound,end,outbound,9);
        const id=`turn:${meta.id}:${target.id}`;
        lanes.push({id,kind:"lane",roadId:meta.road.id,
          intersectionId:intersections.find(i=>key(i.center[0],i.center[2])===meta.endNode)?.id,
          points,next:[target.id],speedLimit:2.4});
        (current.next as string[]).push(id);
      }
    }
  }
  const sidewalks: WalkPath[] = [];
  const crossings: WalkPath[] = [];
  const paths=input.surfaces.filter(s=>s.kind==="path" && Math.abs(s.rotation)<0.001);
  // Every sidewalk has two directed edges and a legal turn-around at each end.
  for (const surface of paths) {
    const alongX=surface.scale[0]>=surface.scale[2];
    const half=(alongX?surface.scale[0]:surface.scale[2])/2-0.32;
    if (half<0.6) continue;
    const first: Point=alongX
      ? [surface.position[0]-half,0.19,surface.position[2]]
      : [surface.position[0],0.19,surface.position[2]-half];
    const last: Point=alongX
      ? [surface.position[0]+half,0.19,surface.position[2]]
      : [surface.position[0],0.19,surface.position[2]+half];
    const width=Math.min(surface.scale[0],surface.scale[2]);
    sidewalks.push({id:`walk:${surface.id}:+`,kind:"sidewalk",points:[first,last],
      next:[`walk:${surface.id}:-`],width});
    sidewalks.push({id:`walk:${surface.id}:-`,kind:"sidewalk",points:[last,first],
      next:[`walk:${surface.id}:+`],width});
  }
  // Match the existing IndustrialStreetMarkings: stripes at junction X + 3.1.
  // Build crossing links ONLY if both raised sidewalks really reach that junction.
  for (const j of intersections) {
    const road=horizontal.find(r=>Math.abs(r.position[2]-j.center[2])<0.1 &&
      j.center[0]>=extent(r)[0] && j.center[0]<=extent(r)[1]);
    if (!road) continue;
    const stripeX=j.center[0]+3.1;
    const onSide=(side: number, arrival: boolean) =>
      sidewalks.filter(s=>s.kind==="sidewalk" && ((s.points[0][2]-road.position[2])*side)>0 &&
        Math.abs(Math.abs(s.points[0][2]-road.position[2]) -
          (road.scale[2]/2 + 1.5))<1.6)
        .map(s=>({edge:s,p:arrival?s.points.at(-1)!:s.points[0]}))
        .filter(v=>Math.abs(v.p[0]-stripeX)<2.1)
        .sort((a,b)=>Math.abs(a.p[0]-stripeX)-Math.abs(b.p[0]-stripeX))[0];
    for (const direction of [1,-1] as const) {
      const from=onSide(direction,true), to=onSide(-direction,false);
      if (!from || !to) continue;
      const id=`cross:${j.id}:${direction}`;
      const points: Point[]=[
        from.p,[stripeX,0.19,from.p[2]],[stripeX,0.19,to.p[2]],to.p
      ];
      crossings.push({id,kind:"crossing",width:1.15,points,next:[to.edge.id]});
      (from.edge.next as string[]).push(id);
    }
  }
  const obstacles=input.props.filter(p=>p.kind==="building" || p.kind==="fence")
    .map(toBox);
  if (input.heroFootprint && Number.isFinite(input.heroFootprint.minX)) {
    obstacles.push({...input.heroFootprint,id:"hero-footprint",kind:"building"});
  }
  // A pavement may have been placed under the wide combined hero AABB.
  // Remove unsafe walking edges AND their crossing links, rather than forcing
  // a pedestrian through a wall at any point along the segment.
  const safeSidewalks=sidewalks.filter(e=>!obstacles.some(o=>edgeHitsObstacle(e,o,.28)));
  const safeWalkIds=new Set(safeSidewalks.map(e=>e.id));
  const safeCrossings=crossings.filter(e=>!obstacles.some(o=>edgeHitsObstacle(e,o,.28)) &&
    e.next.every(id=>safeWalkIds.has(id)));
  for(const e of safeCrossings)safeWalkIds.add(e.id);
  const usableSidewalks=safeSidewalks.map(e=>({...e,next:e.next.filter(id=>safeWalkIds.has(id))}));
  const graph: RoadGraph={coordinateSystem:"three-world-xz",
    lanes,sidewalks:usableSidewalks,crossings:safeCrossings,intersections,obstacles,
    pointsOfInterest:input.props.filter(p=>["bench","market","lamp","tree"].includes(p.kind))
      .map(p=>({id:p.id,kind:p.kind,position:[p.position[0],0.19,p.position[2]] as Point}))
  };
  const agents:AgentSpec[]=[];
  const preferred=(kind:"vehicle"|"pedestrian") =>
    kind==="vehicle"?lanes.filter(l=>!l.id.startsWith("turn:")):sidewalks;
  const candidatesVehicle=preferred("vehicle") as LanePath[];
  const candidatesWalk=usableSidewalks;
  for (const prop of input.props) {
    if (prop.kind!=="pedestrian" && prop.kind!=="vehicle") continue;
    const pool=prop.kind==="vehicle"?candidatesVehicle:candidatesWalk;
    const direction=prop.path?.direction ?? 1;
    const possible=pool.filter(e => {
      if (prop.kind==="pedestrian") return true;
      const start=e.points[0], end=e.points.at(-1)!;
      return (prop.path?.axis==="x" ? Math.sign(end[0]-start[0]) :
        Math.sign(end[2]-start[2]))===direction;
    });
    const ordered=(possible.length?possible:pool)
      .map(edge=>({edge,dist:Math.min(...edge.points.map(point=>distanceXZ(point,prop.position)))}))
      .sort((a,b)=>a.dist-b.dist);
    const selected=ordered.find(v=>v.dist<5) ?? ordered[0];
    if (!selected) continue;
    const len=edgeLength(selected.edge);
    agents.push({id:prop.id,kind:prop.kind,edgeId:selected.edge.id,
      progress:Math.min(len-0.25,Math.max(0.1,(stableUnit(prop.id)*0.83+0.08)*len)),
      speed:prop.kind==="vehicle" ? 3.4+stableUnit(prop.id+"speed")*1.8 : 0.8+stableUnit(prop.id+"speed")*0.7,
      color:prop.color,
      vehicleClass:prop.kind==="vehicle"?(prop.scale[0]>2.2?"truck":stableUnit(prop.id+"class")>.78?"van":"car"):undefined
    });
  }
  return {graph,agents};
}
