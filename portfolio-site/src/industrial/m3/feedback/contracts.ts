export type Material = "brick"|"concrete"|"metal"|"glass"|"wood";
export type Vec3 = readonly [number,number,number];
export type StructuralSnapshot = {
  shellTotal:number; shellIntact:number;
  upperTotal:number; upperRemaining:number;
  supportsTotal:number; supportsRemaining:number;
  unstableClusters:number; unsupportedClusters:number;
  fallingDebris:number; settledDebris:number;
  collapseOccurred:boolean; simulationReady:boolean;
};
export type FeedbackEvent =
 | {type:"impact"; id:string; position:Vec3; material:Material; strength:number; tool?:string}
 | {type:"fracture"; id:string; position:Vec3; material:Material; strength:number}
 | {type:"collapse"; id:string; position:Vec3; strength:number; material?:Material}
 | {type:"stress"; id:string; position:Vec3; strength:number}
 | {type:"dust"; id:string; position:Vec3; material:Material; strength:number; source?:"fracture"|"ground"|"collapse"; volume?:number}
 | {type:"action"; message:string}
 | {type:"reset"};
export type ShakeRequest = {type:"camera-shake-request"; amplitude:number; durationMs:number; source:"m3-feedback"};
export type FeedbackListener = (event:FeedbackEvent)=>void;
export class FeedbackBus {
 private listeners = new Set<FeedbackListener>();
 subscribe(listener:FeedbackListener){this.listeners.add(listener);return ()=>{this.listeners.delete(listener)}}
 emit(event:FeedbackEvent){for(const listener of this.listeners)listener(event)}
}
