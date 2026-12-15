import type {FractureEvent,ReleaseRequest,StructuralSnapshot} from './types';
import {StructuralEngine} from './engine';
import {industrialBlueprint,type BlueprintOptions} from './blueprint';
export interface StructuralPhysicsBridge { release(req:ReleaseRequest):boolean; reset():void; }
export class StructureAdapter {
 readonly engine:StructuralEngine;
 private accumulator=0; private physics:StructuralPhysicsBridge;
 constructor(physics:StructuralPhysicsBridge,options:BlueprintOptions={},maxBodies=32){this.physics=physics;this.engine=new StructuralEngine(industrialBlueprint(options),maxBodies);}
 onFracture(event:FractureEvent){return this.engine.consume(event);}
 update(deltaSeconds:number){this.accumulator+=Math.min(Math.max(0,deltaSeconds),0.25);while(this.accumulator>=1/60){this.accumulator-=1/60;for(const req of this.engine.step())if(!this.physics.release(req))this.engine.rejectRelease(req);}}
 snapshot():StructuralSnapshot{return this.engine.snapshot();}
 reset(){this.accumulator=0;this.physics.reset();this.engine.reset();}
}
