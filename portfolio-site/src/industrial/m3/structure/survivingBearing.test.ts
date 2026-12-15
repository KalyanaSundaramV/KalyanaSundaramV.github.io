import test from 'node:test';
import assert from 'node:assert/strict';
import type {BuildingPartSpec} from '../../../lib/destruction';
import type {StructuralElement} from './types';
import type {PartContinuityAnalysis} from '../fracture/continuity';
import {StructuralEngine,structuralConnectionId} from './engine';
import {lostBearingConnections} from './survivingBearing';

const column:BuildingPartSpec={id:'c',kind:'column',shape:'box',position:[0,2,0],scale:[1,4,1],rotation:[0,0,0],color:'#999999',material:'concrete',level:0,fragmentCount:4};
const slab:BuildingPartSpec={...column,id:'s',kind:'slab',position:[0,4.2,0],scale:[5,.4,5],level:1};
const trim:BuildingPartSpec={...column,id:'t',kind:'detail',position:[0,3.6,0.55],scale:[0.8,0.4,0.2],level:1};

function node(p:BuildingPartSpec):StructuralElement{
  const isTrim=p.kind==='detail';
  return {
    id:p.id,
    kind:p.kind==='column'?'column':isTrim?'trim':'floor',
    position:p.position,
    size:p.scale,
    level:p.level,
    bay:0,
    mass:isTrim?1:10,
    capacity:isTrim?20:100,
    integrity:1,
    load:0,
    state:'intact',
    structural:!isTrim,
    grounded:p.id==='c',
    supports:p.id==='s'||p.id==='t'?['c']:[],
  };
}
function remaining(top:number):PartContinuityAnalysis{
  return {partId:'c',survivingRatio:top/4,isVerticalMember:true,isSpanningMember:false,severed:top<4,groundedTopY:top,hasBottomToTopPath:top===4,hasSpanPath:true,minCrossSectionRatio:1,groundedClusterIds:['a'],detachedClusterIds:[],clusters:[{clusterId:'a',cellIds:[],volume:top,touchesBottom:true,touchesTop:top===4,minWorldY:0,maxWorldY:top,centroidWorld:[0,top/2,0],boundsPosition:[0,top/2,0],boundsScale:[1,top,1]}]};
}
test('bearing screen rejects an original edge when surviving volumes are separated',()=>{
  const engine=new StructuralEngine([node(column),node(slab)]);
  assert.deepEqual(lostBearingConnections([column,slab],engine,new Set(['c']),new Set(),()=>remaining(2)),[structuralConnectionId('c','s')]);
});
test('non-structural trim loses attachment when supporting masonry behind it is cut away',()=>{
  const engine=new StructuralEngine([node(column),node(trim)]);
  assert.deepEqual(lostBearingConnections([column,trim],engine,new Set(['c']),new Set(),()=>remaining(2)),[structuralConnectionId('c','t')]);
});
test('possible surviving bearing is retained; no edge is fabricated',()=>{
  const engine=new StructuralEngine([node(column),node(slab)]);
  assert.deepEqual(lostBearingConnections([column,slab],engine,new Set(['c']),new Set(),()=>remaining(3.9)),[]);
  assert.deepEqual(lostBearingConnections([column,slab],engine,new Set(),new Set(),()=>remaining(2)),[]);
});
test('section factor reduces capacity without modifying authored capacity and resets',()=>{
  const engine=new StructuralEngine([node(column),node(slab)]);
  const member=engine.elements.get('c')!;
  const nominal=engine.capacityFor(member);
  engine.setSectionFactor('c',.4);
  assert.equal(engine.capacityFor(member),nominal*.4);
  assert.equal(member.capacity,100);
  engine.reset();
  assert.equal(engine.capacityFor(engine.elements.get('c')!),nominal);
});
