/** Pure, damage-event-driven gravity stability math. No Rapier or rendering side effects.
 * Capacities are expressed in the same mass-equivalent units as StructuralEngine;
 * moments are mass-equivalent units * scene distance. Not a real engineering model.
 * Contact polygons must describe actual surviving bearing contacts, not foundations
 * below a damaged storey or the full bounding box of a partially severed member.
 */
export type XZ = readonly [number, number];
export type XYZ = readonly [number, number, number];

export interface ClusterMass {
  readonly id: string;
  readonly mass: number;
  readonly center: XYZ;
}
export interface BearingContact {
  readonly id: string;
  readonly polygon: readonly XZ[];
  readonly capacity: number;
}
export interface StabilityResult {
  readonly mass: number;
  readonly centerOfMass: XYZ | null;
  readonly footprint: readonly XZ[];
  readonly supportCapacity: number;
  readonly compressionUtilization: number | null;
  readonly outsideDistance: number | null;
  readonly pivot: XZ | null;
  readonly toppleDirection: XZ | null;
  readonly overturningMoment: number | null;
  readonly momentCapacity: number | null;
  readonly status: 'empty' | 'unsupported' | 'overloaded' | 'overturning' | 'gravity-stable' | 'indeterminate';
}
const EPS = 1e-8;
const cross = (a:XZ,b:XZ,c:XZ) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const finitePoint = (p: readonly number[], n:number) => p.length===n && p.every(Number.isFinite);

export function supportHull(points: readonly XZ[]): XZ[] {
  const sorted=points.map(p=>{
    if(!finitePoint(p,2)) throw new RangeError('Non-finite contact coordinate');
    return [p[0],p[1]] as XZ;
  }).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const unique=sorted.filter((p,i)=>i===0 || p[0]!==sorted[i-1][0] || p[1]!==sorted[i-1][1]);
  if(unique.length<3) return unique;
  const lower:XZ[]=[], upper:XZ[]=[];
  for(const p of unique) {
    while(lower.length>=2 && cross(lower[lower.length-2],lower[lower.length-1],p)<=0) lower.pop();
    lower.push(p);
  }
  for(let i=unique.length-1;i>=0;i--) {
    const p=unique[i];
    while(upper.length>=2 && cross(upper[upper.length-2],upper[upper.length-1],p)<=0) upper.pop();
    upper.push(p);
  }
  lower.pop();upper.pop();
  return lower.concat(upper);
}

export function combinedCenterOfMass(members:readonly ClusterMass[]): {mass:number;center:XYZ|null} {
  let mass=0,x=0,y=0,z=0;
  const ids=new Set<string>();
  for(const m of members) {
    if(ids.has(m.id)) throw new Error('Duplicate cluster member: '+m.id);
    ids.add(m.id);
    if(!Number.isFinite(m.mass)||m.mass<0||!finitePoint(m.center,3)) throw new RangeError('Invalid member '+m.id);
    mass+=m.mass;x+=m.mass*m.center[0];y+=m.mass*m.center[1];z+=m.mass*m.center[2];
  }
  if(![mass,x,y,z].every(Number.isFinite)) throw new RangeError('Mass overflow');
  return {mass,center:mass>EPS?[x/mass,y/mass,z/mass]:null};
}

function nearestOnSegment(p:XZ,a:XZ,b:XZ):XZ {
  const dx=b[0]-a[0], dz=b[1]-a[1], l=dx*dx+dz*dz;
  const t=l>EPS?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/l)):0;
  return [a[0]+t*dx,a[1]+t*dz];
}

export function assessGravityStability(
  members:readonly ClusterMass[], contacts:readonly BearingContact[],
  /** Optional *aggregate*, direction-specific moment limit; do not double-count
   * shared connections. If omitted, unknown moment resistance stays unknown.
   */
  aggregateMomentCapacity?:number,
): StabilityResult {
  const {mass,center}=combinedCenterOfMass(members);
  const points:XZ[]=[];
  const ids=new Set<string>();
  let capacity=0;
  for(const c of contacts) {
    if(ids.has(c.id)) throw new Error('Duplicate bearing contact: '+c.id);
    ids.add(c.id);
    if(!Number.isFinite(c.capacity)||c.capacity<0) throw new RangeError('Invalid contact capacity '+c.id);
    if(c.capacity<=EPS || !c.polygon.length) continue;
    capacity+=c.capacity;
    for(const p of c.polygon) points.push(p);
  }
  if(!Number.isFinite(capacity)) throw new RangeError('Capacity overflow');
  if(aggregateMomentCapacity!==undefined && (!Number.isFinite(aggregateMomentCapacity)||aggregateMomentCapacity<0)) throw new RangeError('Invalid moment limit');
  const footprint=supportHull(points);
  const base={mass,centerOfMass:center,footprint,supportCapacity:capacity,
    compressionUtilization:capacity>EPS?mass/capacity:null,
    outsideDistance:null,pivot:null,toppleDirection:null,overturningMoment:null,
    momentCapacity:aggregateMomentCapacity??null};
  if(!center) return {...base,status:'empty'};
  if(!footprint.length) return {...base,status:'unsupported'};
  const p:XZ=[center[0],center[2]];
  const inside=footprint.length>=3 && footprint.every((a,i)=>cross(a,footprint[(i+1)%footprint.length],p)>=-EPS);
  let pivot:XZ=footprint[0], distance=Infinity;
  for(let i=0;i<footprint.length;i++){
    const n=nearestOnSegment(p,footprint[i],footprint[(i+1)%footprint.length]);
    const d=Math.hypot(p[0]-n[0],p[1]-n[1]);
    if(d<distance){distance=d;pivot=n;}
  }
  const outside=inside?0:distance;
  const direction:XZ|null=outside>EPS?[(p[0]-pivot[0])/outside,(p[1]-pivot[1])/outside]:null;
  const demand=mass*outside;
  const status:StabilityResult['status']=mass>capacity+EPS?'overloaded':
    outside<=EPS?'gravity-stable':
    aggregateMomentCapacity===undefined?'indeterminate':
    demand>aggregateMomentCapacity+EPS?'overturning':'gravity-stable';
  return {...base,outsideDistance:outside,pivot:outside>EPS?pivot:null,toppleDirection:direction,overturningMoment:demand,status};
}

/** Connected components over surviving, verified bonds. The caller chooses
 * which structural members are candidates; proximity alone never creates bonds.
 * Deterministic ordering keeps replays stable and attachments out of duplicate groups.
 */
export function connectedSections(ids:readonly string[], bonds:readonly (readonly [string,string])[]):string[][] {
  const adjacency=new Map<string,string[]>();
  for(const id of ids) adjacency.set(id,[]);
  for(const [a,b] of bonds) {
    if(a===b||!adjacency.has(a)||!adjacency.has(b))continue;
    adjacency.get(a)!.push(b);adjacency.get(b)!.push(a);
  }
  const seen=new Set<string>(), result:string[][]=[];
  for(const id of [...adjacency.keys()].sort()) {
    if(seen.has(id)) continue;
    const stack=[id], group:string[]=[];seen.add(id);
    while(stack.length) {
      const current=stack.pop()!;group.push(current);
      for(const other of adjacency.get(current)!) if(!seen.has(other)){seen.add(other);stack.push(other);}
    }
    result.push(group.sort());
  }
  return result;
}
