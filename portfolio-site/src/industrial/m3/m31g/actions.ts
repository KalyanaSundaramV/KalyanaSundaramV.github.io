import type {ActionConfirmation,StructuralReport} from './types';
export function fractureConfirmation(input:{
  kind:string; removedVolume:number; remainingIntegrity:number; detached?:boolean;
}):ActionConfirmation {
  const amount=Number.isFinite(input.removedVolume)?input.removedVolume.toFixed(2):'unknown';
  if(input.detached)return {title:'Support Lost',detail:`${input.kind} detached; ${amount} volume units removed.`,severity:'critical'};
  if(input.remainingIntegrity<=0)return {title:'Support Lost',detail:`${input.kind} fully fractured; connected supports may fail.`,severity:'critical'};
  if(input.kind==='column')return {title:'Column Weakened',detail:`Column integrity ${Math.round(Math.max(0,input.remainingIntegrity)*100)}%; ${amount} volume units removed.`,severity:'warning'};
  if(['wall','slab','roof','beam'].includes(input.kind))return {title:input.kind==='wall'?'Wall Fractured':input.kind==='slab'?'Floor Fractured':'Structural Part Fractured',
    detail:`${input.kind} integrity ${Math.round(Math.max(0,input.remainingIntegrity)*100)}%; ${amount} volume units removed.`,severity:'warning'};
  return {title:'Material Removed',detail:`${input.kind} impact removed ${amount} volume units.`,severity:'info'};
}
export function transitionConfirmation(before:StructuralReport,after:StructuralReport):ActionConfirmation|null {
  if(before.phase===after.phase)return null;
  switch(after.phase){
    case 'Structural Instability':return {title:'Upper Floor Unstable',detail:`${after.unstableSections} unstable sections; ${after.unsupportedClusters} unsupported clusters.`,severity:'warning'};
    case 'Partial Collapse':return {title:'Partial Collapse',detail:`${after.activeFallingStructuralBodies} structural bodies falling; shell ${after.shellRemaining}/${after.shellTotal} remain.`,severity:'critical'};
    case 'Upper Floors Cleared':return {title:'Upper Floors Cleared',detail:'Upper shell members cleared. Continue with remaining lower shell.',severity:'info'};
    case 'Shell Cleared':return {title:'Shell Cleared',detail:'No intact shell members remain; demolition status verified.',severity:'info'};
    case 'Debris Settling':return {title:'Debris Settling',detail:`${after.activeDebris} active debris fragments still moving.`,severity:'info'};
    case 'Structure Intact':return {title:'Structure Reset',detail:'All structural members restored to intact state.',severity:'info'};
    default:return null;
  }
}
