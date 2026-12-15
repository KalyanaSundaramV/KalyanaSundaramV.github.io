import type { TrafficClass, Point } from "./types";

/** All dimensions are METRES. Path position is ground contact, +Z local forward. */
export interface VehicleDimensions {
  length: number; width: number; height: number;
  wheelRadius: number; wheelbase: number; track: number;
  frontAxle: number; rearAxle: number;
}
export const VEHICLE_DIMENSIONS: Readonly<Record<TrafficClass, VehicleDimensions>> = {
  car:   { length: 4.40, width: 1.82, height: 1.63, wheelRadius: .36, wheelbase: 2.70, track: 1.66, frontAxle: 1.35, rearAxle: -1.35 },
  van:   { length: 5.25, width: 2.03, height: 2.24, wheelRadius: .43, wheelbase: 3.46, track: 1.88, frontAxle: 1.73, rearAxle: -1.73 },
  truck: { length: 7.10, width: 2.31, height: 2.77, wheelRadius: .47, wheelbase: 4.54, track: 2.12, frontAxle: 2.27, rearAxle: -2.27 }
};
export const dimensionsFor = (kind?: TrafficClass) => VEHICLE_DIMENSIONS[kind ?? "car"];
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
export const approach = (current: number, target: number, maxDelta: number) =>
  current + clamp(target-current, -Math.max(0,maxDelta), Math.max(0,maxDelta));
export const expDamping = (ratePerSecond:number, dt:number) =>
  1-Math.exp(-Math.max(0,ratePerSecond)*Math.max(0,dt));

/** Deterministic bumper spacing, including speed-dependent headway. */
export function followingGap(leaderLength: number, followerLength: number, followerSpeed: number): number {
  return (leaderLength+followerLength)*.5 + .8 + Math.max(0,followerSpeed)*.85;
}
export function brakingSpeed(distanceToStopMeters:number, deceleration=5.5):number{
  return Math.sqrt(Math.max(0,2*deceleration*Math.max(0,distanceToStopMeters)));
}
export function wheelAngularSpeed(speedMetersPerSecond:number, wheelRadiusMeters:number){
  return Math.max(0,speedMetersPerSecond)/Math.max(.01,wheelRadiusMeters);
}
/** Bicycle model: wheels anticipate local curvature, limited to plausible steering lock. */
export function steeringForCurvature(headingChangeRadians:number, lookAheadMeters:number, wheelbaseMeters:number){
  return clamp(Math.atan(wheelbaseMeters*Math.sin(headingChangeRadians)/
    Math.max(.5,lookAheadMeters)), -.44,.44);
}
export function distance(a: Point,b:Point):number{
  return Math.hypot(b[0]-a[0],b[2]-a[2]);
}

/** Ground-plane oriented vehicle rectangle. +Z is forward; position is the centre. */
export interface VehiclePose {
  position: Point;
  heading: number;
  vehicleClass?: TrafficClass;
}
export interface VehicleFootprint {
  corners: readonly (readonly [number, number])[];
  forward: readonly [number, number];
  right: readonly [number, number];
}
export function vehicleFootprint(pose: VehiclePose, inset=0.04): VehicleFootprint {
  const dimensions=dimensionsFor(pose.vehicleClass);
  const halfLength=Math.max(0,dimensions.length*.5-inset);
  const halfWidth=Math.max(0,dimensions.width*.5-inset);
  const forward:[number,number]=[Math.sin(pose.heading),Math.cos(pose.heading)];
  const right:[number,number]=[Math.cos(pose.heading),-Math.sin(pose.heading)];
  return {
    forward,right,
    corners: ([[halfLength,halfWidth],[halfLength,-halfWidth],
      [-halfLength,halfWidth],[-halfLength,-halfWidth]] as const).map(([f,r])=>[
      pose.position[0]+f*forward[0]+r*right[0],
      pose.position[2]+f*forward[1]+r*right[1]
    ] as const)
  };
}
/** Positive depth only when two oriented bodies overlap; zero for tangency. */
export function footprintPenetration(a:VehiclePose,b:VehiclePose,inset=.04):number{
  if(Math.abs(a.position[1]-b.position[1])>.75)return 0;
  const da=dimensionsFor(a.vehicleClass),db=dimensionsFor(b.vehicleClass);
  if(Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2])>
    (Math.hypot(da.length,da.width)+Math.hypot(db.length,db.width))*.5)return 0;
  const A=vehicleFootprint(a,inset),B=vehicleFootprint(b,inset);
  let shallowest=Infinity;
  for(const axis of [A.forward,A.right,B.forward,B.right]){
    let aMin=Infinity,aMax=-Infinity,bMin=Infinity,bMax=-Infinity;
    for(const p of A.corners){
      const t=p[0]*axis[0]+p[1]*axis[1];
      aMin=Math.min(aMin,t);aMax=Math.max(aMax,t);
    }
    for(const p of B.corners){
      const t=p[0]*axis[0]+p[1]*axis[1];
      bMin=Math.min(bMin,t);bMax=Math.max(bMax,t);
    }
    const overlap=Math.min(aMax,bMax)-Math.max(aMin,bMin);
    if(overlap<=0)return 0;
    shallowest=Math.min(shallowest,overlap);
  }
  return shallowest;
}
export function sweptFootprintPenetration(
  from:VehiclePose,to:VehiclePose,otherFrom:VehiclePose,otherTo:VehiclePose
):number{
  let maximum=0;
  const delta=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
  for(const alpha of [0,.25,.5,.75,1]){
    const mix=(a:VehiclePose,b:VehiclePose):VehiclePose=>({
      vehicleClass:a.vehicleClass,
      position:[
        a.position[0]+(b.position[0]-a.position[0])*alpha,
        a.position[1]+(b.position[1]-a.position[1])*alpha,
        a.position[2]+(b.position[2]-a.position[2])*alpha
      ],
      heading:a.heading+delta(a.heading,b.heading)*alpha
    });
    maximum=Math.max(maximum,footprintPenetration(mix(from,to),mix(otherFrom,otherTo)));
  }
  return maximum;
}
/** Stopping clearance including a small fixed response delay. */
export function safeStoppingDistance(speed:number,deceleration=5.6,responseSeconds=1/30):number{
  const v=Math.max(0,speed);
  return v*responseSeconds+v*v/(2*Math.max(.01,deceleration));
}
