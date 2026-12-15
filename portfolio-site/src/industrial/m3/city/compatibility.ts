/**
 * One-way compatibility seam for the baseline axis-only traffic mover.
 * This intentionally does NOT drive graph agents. A future agent worker
 * should replace these temporary legacy actors using M3_ROAD_GRAPH.lanes.
 */
import type { EnvironmentLayout, EnvironmentProp } from "@/lib/destruction";
import { M3_ROAD_GRAPH } from "./roadGraph";

/** Preserve a few legacy traffic actors solely on one genuinely straight road. */
export function createM3DCompatibilityLayout(legacy: EnvironmentLayout): EnvironmentLayout {
  const target=M3_ROAD_GRAPH.edges.find(e=>
    e.id===M3_ROAD_GRAPH.compatibility.legacyStraightEdgeId)!;
  const start=target.centerline[0],end=target.centerline[target.centerline.length-1];
  const midX=(start[0]+end[0])*.5,midZ=(start[2]+end[2])*.5;
  const roadSpan=Math.abs(end[0]-start[0]);
  const reserve=3.2;
  const halfTravel=Math.max(.5,roadSpan*.5-reserve);
  const vehicles=legacy.props.filter(p=>p.kind==="vehicle"&&p.path?.axis==="x").slice(0,4);
  const props:EnvironmentProp[]=vehicles.map((p,i)=>{
    const direction:(1|-1)=i%2===0?1:-1;
    return {...p,id:`m3d-compat:${p.id}`,position:[midX,p.position[1],
      midZ] as EnvironmentProp["position"],rotation:0,
      path:{...p.path!,axis:"x",direction,distance:halfTravel,
        speed:Math.min(p.path!.speed,.8)}};
  });
  // Empty legacy surfaces prevents the old orthogonal road grid, rail and
  // generated plot-bound props from clipping through the new geometry.
  return {surfaces:[],props,overviewDistance:legacy.overviewDistance};
}
