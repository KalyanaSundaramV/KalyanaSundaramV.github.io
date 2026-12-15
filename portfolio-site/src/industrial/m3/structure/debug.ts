import type {StructuralEngine} from './engine';
export function graphDebug(engine:StructuralEngine) {
  return {nodes:[...engine.elements.values()].map(e=>({
    id:e.id,kind:e.kind,state:e.state,integrity:e.integrity,
    load:e.load,capacity:e.capacity*e.integrity,
    supports:e.supports.length,position:e.position,structural:e.structural
  })),edges:[...engine.elements.values()].flatMap(e=>e.supports.map(s=>({from:s,to:e.id})))};
}
const escape=(s:string)=>s.replace(/\\/g,'\\\\').replace(/"/g,'\\"');
export function graphDOT(engine:StructuralEngine) {
  const g=graphDebug(engine);
  return ['digraph structure {','rankdir=BT;',
    ...g.nodes.map(n=>`"${escape(n.id)}" [label="${escape(n.id)}\\n${n.state}" color="${
      ['unstable','overloaded','releasing'].includes(n.state)?'orange':
      n.state==='destroyed'?'red':'green'}"];`),
    ...g.edges.map(e=>`"${escape(e.from)}" -> "${escape(e.to)}";`),'}'].join('\n');
}
