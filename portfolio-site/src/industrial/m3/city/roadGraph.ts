/**
 * M3-D world-space district contract, metres, +Y up, X/Z ground plane.
 * All road and pedestrian geometry is derived from these exact graph links.
 * Deterministic and intentionally independent of React, Rapier and Three.
 */
export type XZ = readonly [number, number];
export type XYZ = readonly [number, number, number];
export type RoadClass = "collector" | "local" | "service" | "alley";
export type RoadNode = { id: string; position: XYZ; junctionRadius: number };
export type Lane = {
  id: string; edgeId: string; from: string; to: string;
  travelDirection: "forward" | "reverse"; centerline: XYZ[];
  maxSpeedMps: number; widthM: number;
};
export type RoadEdge = {
  id: string; from: string; to: string; roadClass: RoadClass;
  widthM: number; shoulderM: number; speedMps: number;
  centerline: XYZ[]; lanes: Lane[];
};
export type WalkNode = { id: string; position: XYZ; kind: "portal" | "crossing" };
export type WalkLink = {
  id: string; from: string; to: string;
  kind: "sidewalk" | "corner" | "crosswalk"; centerline: XYZ[];
  widthM: number; accessible: boolean;
};
export type PedestrianSafeZone = {
  id: string; kind: "corner" | "sidewalk"; center: XYZ; radiusM: number;
};
export type CrossingNode = { id: string; nodeId: string; position: XYZ; walkLinkId: string };
export type DistrictRoadGraph = {
  schemaVersion: "m3d-roadgraph/1.0";
  units: "metres"; coordinateSystem: "right-handed-X-east-Y-up-Z-south";
  trafficHand: "right"; nodes: RoadNode[]; edges: RoadEdge[];
  lanes: Lane[]; pedestrianNodes: WalkNode[]; sidewalkPaths: WalkLink[];
  crossingNodes: CrossingNode[]; pedestrianSafeZones: PedestrianSafeZone[];
  compatibility: { legacyStraightEdgeId: string; legacyTrafficAxis: "x" };
};
type NodeInput = readonly [string, number, number];
type EdgeInput = readonly [string, string, string, RoadClass, number, number?];

/**
 * M3.1-C: a hierarchy of mostly straight working streets.
 * Preserve stable junction/edge IDs for the live agent graph. Exterior streets
 * frame the district; short service spurs and lanes enter real yard blocks.
 * Curvature is reserved for two approach transitions, not decorative loops.
 */
const NODE_LAYOUT: readonly NodeInput[] = [
  ["a",-53,-39], ["b",-30,-39], ["c",8,-39], ["d",39,-39],
  ["e",51,-23], ["f",51,18], ["g",39,38], ["h",8,38],
  ["i",-21,38], ["j",-50,19], ["k",-53,-12],
  ["l",-30,-23], ["m",-7,-23], ["n",26,-23],
  ["o",-30,18], ["p",-8,18], ["q",14,18], ["r",34,18],
  ["s",-8,29], ["t",12,-31],
];
const EDGE_LAYOUT: readonly EdgeInput[] = [
  ["west-docks","a","b","collector",7.4],
  ["quarry-way","b","c","local",6.4],
  ["foundry-outer","c","d","collector",7.4],
  ["east-ramp","d","e","collector",7.2],
  ["east-rise","e","f","collector",7.4],
  ["ridge-link","f","g","local",5.9],
  ["north-yard","g","h","local",6.4],
  ["copper-road","h","i","collector",7],
  ["northwest-bend","i","j","local",5.9],
  ["canal-turn","j","k","local",6],
  ["canal-drive","k","a","collector",7.2],
  ["dock-access","b","l","service",4.8],
  ["west-foundry","l","m","local",6.3],
  ["southern-cut","m","n","collector",7],
  ["steel-siding","n","d","local",6],
  ["kiln-alley","k","l","alley",4],
  ["mill-lane","l","o","local",5.8],
  ["canal-access","o","j","service",4.8],
  ["market-west","o","p","local",6.6],
  ["market-frontage","p","q","collector",7.3],
  ["market-east","q","r","local",6.6],
  ["east-works","r","f","service",4.8],
  ["upper-bypass","r","g","local",5.8],
  ["east-foundry","n","r","collector",7],
  ["kiln-south","m","c","service",4.8],
  ["backlot-track","m","t","alley",4],
  ["freight-cut","t","n","service",4.8],
  ["cut-to-quarry","t","c","alley",4],
  ["north-passage","p","s","service",4.8],
  ["north-alley","s","i","alley",4],
];

const PI2 = Math.PI * 2;
const norm = (x: number,z: number): XZ => {
  const d = Math.hypot(x,z) || 1;
  return [x/d,z/d];
};
const distance = (a: XZ,b: XZ) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const worldY = (x: number,z: number) =>
  0.077 + 0.013 * Math.sin(x*0.058) * Math.cos(z*0.046);
const vec3 = (p: XZ, dy=0): XYZ => [p[0],worldY(p[0],p[1])+dy,p[1]];

/** Height is deliberately shallow. The existing physics floor stays at y=0. */
export function roadElevation(x:number,z:number) {return worldY(x,z);}
export function sampleRoad(a: XZ,b: XZ,bend: number): XYZ[] {
  const length = distance(a,b);
  const count = Math.max(9,Math.ceil(length/2));
  const [nx,nz]=norm(-(b[1]-a[1]),b[0]-a[0]);
  return Array.from({length:count+1},(_,i)=>{
    const t=i/count;
    const wobble=Math.sin(t*Math.PI)*bend;
    return vec3([a[0]+(b[0]-a[0])*t+nx*wobble,
      a[1]+(b[1]-a[1])*t+nz*wobble]);
  });
}
export function tangentAt(points: readonly XYZ[],i:number): XZ {
  const a=points[Math.max(0,i-1)];
  const b=points[Math.min(points.length-1,i+1)];
  return norm(b[0]-a[0],b[2]-a[2]);
}
export function offsetLine(points:readonly XYZ[], offset:number): XYZ[] {
  return points.map((p,i)=>{
    const [dx,dz]=tangentAt(points,i);
    return [p[0]-dz*offset,p[1],p[2]+dx*offset];
  });
}
const pathLength=(points:readonly XYZ[])=>points.slice(1).reduce(
  (sum,p,i)=>sum+Math.hypot(p[0]-points[i][0],p[2]-points[i][2]),0);
function clippedCenterline(points: readonly XYZ[],start:number,end:number): XYZ[] {
  const total=pathLength(points);
  const from=Math.min(start,total*.38),to=Math.max(from+.3,total-Math.min(end,total*.38));
  const out: XYZ[]=[];
  let walked=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],segment=Math.hypot(b[0]-a[0],b[2]-a[2]);
    for(const [dist,isEnd] of [[from,false],[to,true]] as const) {
      if(dist>=walked-1e-5&&dist<=walked+segment+1e-5){
        const t=Math.max(0,Math.min(1,(dist-walked)/segment));
        const p: XYZ=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,
          a[2]+(b[2]-a[2])*t];
        if(isEnd){if(!out.length)out.push(p);else out.push(p);}
        else out.push(p);
      }
    }
    if(walked+segment>from&&walked+segment<to) out.push(b);
    walked+=segment;
  }
  return out.length>=2?out:points.slice();
}
const normalAngle = (angle:number) => ((angle%PI2)+PI2)%PI2;
function nodeRay(edge:RoadEdge, at:string): XZ {
  const p=edge.centerline;
  return edge.from===at
    ? norm(p[2][0]-p[0][0],p[2][2]-p[0][2])
    : norm(p[p.length-3][0]-p[p.length-1][0],p[p.length-3][2]-p[p.length-1][2]);
}
function safeNodeId(edge:string,side:number,node:string){
  return `walk:${edge}:${side>0?"L":"R"}:${node}`;
}
export function createRoadGraph(): DistrictRoadGraph {
  const nodes=NODE_LAYOUT.map(([id,x,z]):RoadNode=>({
    id,position:[x,worldY(x,z),z],junctionRadius:6.7,
  }));
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const edges=EDGE_LAYOUT.map(([id,from,to,roadClass,widthM,bend=0]):RoadEdge=>{
    const p=byId.get(from)!.position,q=byId.get(to)!.position;
    const centerline=sampleRoad([p[0],p[2]],[q[0],q[2]],bend);
    const laneWidth=widthM*.43;
    const speedMps=roadClass==="collector"?10.5:roadClass==="local"?7.5:
      roadClass==="service"?4.5:3;
    const ab=offsetLine(centerline,widthM*.22);
    const ba=offsetLine(centerline,-widthM*.22).reverse();
    return {
      id,from,to,roadClass,widthM,shoulderM:roadClass==="alley"?.23:.43,
      speedMps,centerline,
      lanes:[
        {id:`lane:${id}:forward`,edgeId:id,from,to,travelDirection:"forward",
          centerline:ab,maxSpeedMps:speedMps,widthM:laneWidth},
        {id:`lane:${id}:reverse`,edgeId:id,from:to,to:from,travelDirection:"reverse",
          centerline:ba,maxSpeedMps:speedMps,widthM:laneWidth},
      ],
    };
  });
  const pedestrianNodes:WalkNode[]=[];
  const sidewalkPaths:WalkLink[]=[];
  const crossingNodes:CrossingNode[]=[];
  const pedestrianSafeZones:PedestrianSafeZone[]=[];
  const portals=new Map<string,{walkId:string;point:XYZ;angle:number;edgeId:string}[]>();
  for (const node of nodes) portals.set(node.id,[]);
  for(const edge of edges) {
    const offset=edge.widthM*.5+1.37;
    // Clip at node's ring, making the sidewalk actually meet the intersection apron.
    const trim=Math.sqrt(Math.max(1,6.7**2-offset**2));
    const path=clippedCenterline(edge.centerline,trim,trim);
    for(const side of [-1,1]){
      const line=offsetLine(path,offset*side).map(
        p=>[p[0],p[1]+0.115,p[2]] as XYZ);
      const aId=safeNodeId(edge.id,side,edge.from),bId=safeNodeId(edge.id,side,edge.to);
      pedestrianNodes.push({id:aId,position:line[0],kind:"portal"},
        {id:bId,position:line[line.length-1],kind:"portal"});
      sidewalkPaths.push({id:`sidewalk:${edge.id}:${side>0?"L":"R"}`,
        from:aId,to:bId,kind:"sidewalk",centerline:line,widthM:1.62,accessible:true});
      for(const [id,at,index] of [[aId,edge.from,0],[bId,edge.to,line.length-1]] as const){
        const node=byId.get(at)!;
        const pos=line[index];
        const angle=normalAngle(Math.atan2(pos[2]-node.position[2],pos[0]-node.position[0]));
        portals.get(at)!.push({walkId:id,point:pos,angle,edgeId:edge.id});
        pedestrianSafeZones.push({id:`safe:${id}`,kind:"sidewalk",center:pos,radiusM:.81});
      }
    }
  }
  // A crosswalk is transverse to each *road approach*, not an ornamental
  // striped ring. Sidewalk corners connect different approach portals.
  for(const node of nodes) {
    const entries=portals.get(node.id)!.sort((a,b)=>a.angle-b.angle);
    const radius=node.junctionRadius;
    for(let i=0;i<entries.length;i++){
      const a=entries[i],b=entries[(i+1)%entries.length];
      const sweep=normalAngle(b.angle-a.angle);
      if(sweep<.0001)continue;
      const sameApproach=a.edgeId===b.edgeId;
      const kind=sameApproach?"crosswalk":"corner";
      let line:XYZ[];
      if(sameApproach){
        // Straight crossing perpendicular to vehicle travel, with slightly
        // raised endpoints at the dropped curb and road-height paint inside.
        const middle:XYZ=[(a.point[0]+b.point[0])*.5,
          worldY((a.point[0]+b.point[0])*.5,(a.point[2]+b.point[2])*.5)+.033,
          (a.point[2]+b.point[2])*.5];
        line=[a.point,middle,b.point];
      }else{
        const midTheta=a.angle+sweep*.5;
        const midX=node.position[0]+Math.cos(midTheta)*radius;
        const midZ=node.position[2]+Math.sin(midTheta)*radius;
        line=[a.point,[midX,worldY(midX,midZ)+.12,midZ],b.point];
      }
      const id=`walk-junction:${node.id}:${i}`;
      sidewalkPaths.push({id,from:a.walkId,to:b.walkId,kind,
        centerline:line,widthM:sameApproach?1.9:1.8,accessible:true});
      const mid=line[1];
      if(sameApproach){
        crossingNodes.push({id:`cross:${node.id}:${i}`,nodeId:node.id,
          position:mid,walkLinkId:id});
      }else{
        pedestrianSafeZones.push({id:`safe-corner:${node.id}:${i}`,
          kind:"corner",center:mid,radiusM:.82});
      }
    }
  }
  return {
    schemaVersion:"m3d-roadgraph/1.0",units:"metres",
    coordinateSystem:"right-handed-X-east-Y-up-Z-south",trafficHand:"right",
    nodes,edges,lanes:edges.flatMap(e=>e.lanes),pedestrianNodes,sidewalkPaths,
    crossingNodes,pedestrianSafeZones,
    compatibility:{legacyStraightEdgeId:"market-frontage",legacyTrafficAxis:"x"},
  };
}
export const M3_ROAD_GRAPH = createRoadGraph();
export function graphToJSON(graph:DistrictRoadGraph=M3_ROAD_GRAPH):string{
  return JSON.stringify(graph,null,2);
}
