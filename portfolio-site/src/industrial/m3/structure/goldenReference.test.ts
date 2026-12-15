import test from 'node:test';
import assert from 'node:assert/strict';
import {assessGravityStability, connectedSections, supportHull, type BearingContact, type ClusterMass} from './stability';
import {summarizeFrameTimes} from '../m31g/frameStatistics';
import {QualityGovernor,type QualityWindow} from '../m31g/qualityGovernor';
import { createBuilding, scenePresets, type BuildingPartSpec } from '../../../lib/destruction';
import { withHeroInteriors } from './heroInterior';
import { actualStructure } from './actualStructure';
import { StructuralReliability } from './reliability';
import {
  buildCompoundClusterSpecs,
  evaluateSecondaryImpact,
  MAX_SECONDARY_IMPACTS_PER_TICK,
  SimTickScheduler,
} from './compoundCluster';
import { FrameProfiler } from '../m31g/diagnostics';

const section:ClusterMass[]=[{id:'upper',mass:100,center:[0,4,0]}];
function foot(id:string,x:number,z:number,capacity=100):BearingContact{
  return {id,capacity,polygon:[[x-.2,z-.2],[x+.2,z-.2],[x+.2,z+.2],[x-.2,z+.2]]};
}
const supports=[foot('front-left',-2,2),foot('front-right',2,2),foot('rear-left',-2,-2),foot('rear-right',2,-2)];
test('intact gravity support is stable',()=>assert.equal(assessGravityStability(section,supports,0).status,'gravity-stable'));
test('four asymmetric support patterns predict the missing side',()=>{
  const cases=[
    {kept:[supports[0],supports[1]],axis:1,sign:-1},
    {kept:[supports[2],supports[3]],axis:1,sign:1},
    {kept:[supports[0],supports[2]],axis:0,sign:1},
    {kept:[supports[1],supports[3]],axis:0,sign:-1}
  ];
  for(const c of cases){
    const r=assessGravityStability(section,c.kept,0);
    assert.equal(r.status,'overturning');
    assert.ok(r.toppleDirection);
    assert.ok(r.toppleDirection[c.axis]*c.sign>.99);
  }
});
test('unknown bending resistance does not prove failure',()=>assert.equal(assessGravityStability(section,supports.slice(0,2)).status,'indeterminate'));
test('moment resistance can sustain cantilever',()=>assert.equal(assessGravityStability(section,supports.slice(0,2),1000).status,'gravity-stable'));
test('centered overloaded support is not classified as directional toppling',()=>{
  const r=assessGravityStability(section,[foot('center',0,0,50)],0);
  assert.equal(r.status,'overloaded');assert.equal(r.toppleDirection,null);
});
test('no bearing and removed connections',()=>{
  assert.equal(assessGravityStability(section,[]).status,'unsupported');
  assert.deepEqual(connectedSections(['c','a','b'],[['a','b']]),[['a','b'],['c']]);
});
test('corner loss uses actual triangular support polygon',()=>{
  const r=assessGravityStability([{id:'corner',mass:10,center:[1.5,3,1.5]}],supports.filter(s=>s.id!=='front-right'),0);
  assert.equal(r.status,'overturning');assert.ok(r.toppleDirection![0]>.6&&r.toppleDirection![1]>.6);
});
test('hull is deterministic and rejects invalid input',()=>{
  assert.deepEqual(supportHull([[0,0],[1,0],[0,0],[0,1]]),[[0,0],[1,0],[0,1]]);
  assert.throws(()=>supportHull([[NaN,0]]));
});
test('unclamped FPS and true slowest one-percent average',()=>{
  assert.equal(summarizeFrameTimes([1000/12]).fps,12);
  assert.equal(summarizeFrameTimes([5]).fps,200);
  const r=summarizeFrameTimes([...Array(198).fill(16),50,150]);
  assert.equal(r.onePercentLowFps,10);
  assert.equal(r.p99Ms,16);
  assert.equal(summarizeFrameTimes([]).fps,null);
});
function sample(nowMs:number,poor=true,gpuBound:boolean|null=true):QualityWindow{
  return {nowMs,durationMs:1000,samples:60,fps:poor?50:60,onePercentLowFps:poor?40:59.5,p95Ms:poor?22:16.67,visible:true,gpuBound};
}
test('governor needs sustained GPU pressure; respects cooldown and CPU bounds',()=>{
  const g=new QualityGovernor(2);
  assert.equal(g.update(sample(1000)).tier,0);
  assert.equal(g.update(sample(2000)).tier,0);
  assert.equal(g.update(sample(3000)).tier,1);
  assert.equal(g.update(sample(4000)).tier,1);
  for(let t=5000;t<=9000;t+=1000)assert.equal(g.update(sample(t,true,false)).tier,1);
  for(let t=10000;t<=18000;t+=1000)assert.equal(g.update(sample(t,false)).tier,1);
  assert.equal(g.update(sample(19000,false)).tier,0);
});
function industrialHeroParts(): BuildingPartSpec[] {
  const preset = scenePresets.find((p) => p.id === 'industrial')!;
  return withHeroInteriors(preset, createBuilding(preset));
}

test('default governor cannot reduce quality',()=>{
  const g=new QualityGovernor();
  for(let t=1000;t<=5000;t+=1000)assert.equal(g.update(sample(t)).tier,0);
});

test('grounded walls and columns preserve actual structural kind and are not promoted to foundation', () => {
  const parts = industrialHeroParts();
  const elements = actualStructure(parts);
  const foundations = elements.filter((e) => e.kind === 'foundation');
  assert.equal(foundations.length, 1);
  // Soil-resting wall/column (without foundation slab) gets grounded: true while preserving real kind
  const soilParts: BuildingPartSpec[] = [
    {
      id: 'soil-col',
      kind: 'column',
      shape: 'box',
      position: [0, 1.5, 0],
      scale: [0.4, 3.0, 0.4],
      rotation: [0, 0, 0],
      material: 'concrete',
      color: '#999999',
      level: 0,
      fragmentCount: 6,
    },
    {
      id: 'soil-wall',
      kind: 'wall',
      shape: 'box',
      position: [2, 1.5, 0],
      scale: [3.0, 3.0, 0.3],
      rotation: [0, 0, 0],
      material: 'brick',
      color: '#aa5544',
      level: 0,
      fragmentCount: 8,
    },
  ];
  const soilElements = actualStructure(soilParts);
  assert.equal(soilElements.filter((e) => e.kind === 'foundation').length, 0);
  assert.equal(soilElements.filter((e) => e.grounded).length, 2);
  assert.deepEqual(soilElements.map((e) => e.kind).sort(), ['column', 'wall']);
});

test('intact 311-part Industrial hero is gravity-stable with zero unsupported members', () => {
  const parts = industrialHeroParts();
  const rel = new StructuralReliability(parts);
  const res = rel.analyze(new Set(), new Map());
  assert.equal(res.unsupportedIds.length, 0);
  assert.equal(res.overloadedIds.length, 0);
  assert.equal(res.overturningIds.length, 0);
  assert.equal(res.stabilityStatus, 'gravity-stable');
});

test('stripping exterior ground supports overloads the four interior columns (no levitating shell)', () => {
  const parts = industrialHeroParts();
  const rel = new StructuralReliability(parts);
  const failed = new Set<string>();
  for (const p of parts) {
    const bottomY = p.position[1] - p.scale[1] * 0.5;
    if (bottomY < 1.2 && (p.kind === 'wall' || p.kind === 'column')) {
      const isInteriorColumn = p.kind === 'column' && Math.abs(p.position[2]) < 3.5;
      if (!isInteriorColumn) failed.add(p.id);
    }
  }
  const res = rel.analyze(failed, new Map());
  assert.equal(res.stabilityStatus, 'overloaded');
  assert.ok(res.overloadedIds.length >= 50, `expected progressive overload cascade, got ${res.overloadedIds.length}`);
  assert.ok(res.unsupportedIds.length >= 200, `expected major building collapse, got ${res.unsupportedIds.length}`);
});

test('heavy partial damage to ground supports triggers progressive overload without full deletion', () => {
  const parts = industrialHeroParts();
  const rel = new StructuralReliability(parts);
  const integrity = new Map<string, number>();
  for (const p of parts) {
    const bottomY = p.position[1] - p.scale[1] * 0.5;
    if (bottomY < 1.2 && (p.kind === 'wall' || p.kind === 'column')) {
      integrity.set(p.id, 0.25);
    }
  }
  const res = rel.analyze(new Set(), integrity);
  assert.ok(res.overloadedIds.length > 0, 'severely weakened ground supports should overload under building weight');
  assert.ok(res.unsupportedIds.length > 0, 'progressive overload must release dependent upper structure');
});

test('asymmetric ground support removal on all four sides triggers directional overturning toward missing side', () => {
  const parts = industrialHeroParts();
  const scenarios: Array<{
    name: string;
    keep: (p: BuildingPartSpec) => boolean;
    axis: 0 | 1;
    sign: 1 | -1;
  }> = [
    { name: 'rear-only -> topple +Z', keep: (p) => p.position[2] < -1.5, axis: 1, sign: 1 },
    { name: 'front-only -> topple -Z', keep: (p) => p.position[2] > 1.5, axis: 1, sign: -1 },
    { name: 'left-only -> topple +X', keep: (p) => p.position[0] < 0.5, axis: 0, sign: 1 },
    { name: 'right-only -> topple -X', keep: (p) => p.position[0] > 5.8, axis: 0, sign: -1 },
  ];

  for (const s of scenarios) {
    const rel = new StructuralReliability(parts);
    const failed = new Set<string>();
    for (const p of parts) {
      const bottomY = p.position[1] - p.scale[1] * 0.5;
      if (bottomY < 1.2 && (p.kind === 'wall' || p.kind === 'column') && !s.keep(p)) {
        failed.add(p.id);
      }
    }
    const res = rel.analyze(failed, new Map());
    assert.equal(res.stabilityStatus, 'overturning', `${s.name}: expected overturning, got ${res.stabilityStatus}`);
    assert.ok(res.overturningDirection, `${s.name}: expected topple direction`);
    assert.ok(
      res.overturningDirection[s.axis] * s.sign > 0.85,
      `${s.name}: direction ${res.overturningDirection.join(',')} should align with axis ${s.axis} sign ${s.sign}`,
    );
    assert.ok(res.clusters.length >= 1, `${s.name}: expected connected failure clusters`);
  }
});

test('buildCompoundClusterSpecs creates coherent compound rigid-body specs around true COM', () => {
  const parts = industrialHeroParts();
  const byId = new Map(parts.map((p) => [p.id, p]));
  const sampleMembers = parts.filter((p) => p.level === 2 && (p.kind === 'wall' || p.kind === 'slab' || p.kind === 'beam')).slice(0, 8);
  const specs = buildCompoundClusterSpecs(
    {
      id: 'cluster-test',
      memberIds: sampleMembers.map((p) => p.id),
      centerOfMass: [0, 7, 0],
      totalMass: 1000,
      reason: 'overturning',
      toppleDirection: [1, 0],
      pivot: [0, 0],
    },
    byId,
  );
  assert.equal(specs.length, 1);
  assert.equal(specs[0].members.length, sampleMembers.length);
  // Mass-weighted local positions must sum to [0, 0, 0] around COM
  let mx = 0, my = 0, mz = 0;
  for (const m of specs[0].members) {
    mx += m.mass * m.localPosition[0];
    my += m.mass * m.localPosition[1];
    mz += m.mass * m.localPosition[2];
  }
  assert.ok(Math.abs(mx) < 1e-4 && Math.abs(my) < 1e-4 && Math.abs(mz) < 1e-4);
});

test('evaluateSecondaryImpact respects thresholds, per-tick dedupe, cap, and bond-break splitting', () => {
  const dedupe = new Set<string>();
  const weak = evaluateSecondaryImpact({
    sourceBodyId: 'c1',
    targetPartId: 'w1',
    targetMaterial: 'concrete',
    impactSpeed: 0.8,
    bodyMass: 500,
    dropHeight: 0.2,
    tickDedupeSet: dedupe,
    tickImpactCount: 0,
  });
  assert.equal(weak.shouldDamageTarget, false);
  assert.equal(weak.shouldSplitCluster, false);

  const strong = evaluateSecondaryImpact({
    sourceBodyId: 'c1',
    targetPartId: 'w1',
    targetMaterial: 'brick',
    impactSpeed: 4.5,
    bodyMass: 600,
    dropHeight: 2.0,
    tickDedupeSet: dedupe,
    tickImpactCount: 0,
  });
  assert.equal(strong.shouldDamageTarget, true);
  assert.ok(strong.energy >= 28);
  assert.equal(strong.shouldSplitCluster, true);

  // Same pair in the same tick is deduplicated
  const dup = evaluateSecondaryImpact({
    sourceBodyId: 'c1',
    targetPartId: 'w1',
    targetMaterial: 'brick',
    impactSpeed: 5.0,
    bodyMass: 600,
    dropHeight: 2.0,
    tickDedupeSet: dedupe,
    tickImpactCount: 1,
  });
  assert.equal(dup.shouldDamageTarget, false);

  // Cap enforced
  const capped = evaluateSecondaryImpact({
    sourceBodyId: 'c1',
    targetPartId: 'w2',
    targetMaterial: 'brick',
    impactSpeed: 5.0,
    bodyMass: 600,
    dropHeight: 2.0,
    tickDedupeSet: dedupe,
    tickImpactCount: MAX_SECONDARY_IMPACTS_PER_TICK,
  });
  assert.equal(capped.shouldDamageTarget, false);
});

test('SimTickScheduler honors pause, timeScale, and clean reset', () => {
  const sched = new SimTickScheduler();
  const fired: string[] = [];
  sched.schedule('a', 0.2, () => fired.push('a'));
  sched.schedule('b', 0.4, () => fired.push('b'));

  // Paused -> nothing fires
  assert.equal(sched.advance(0.1, 0), 0);
  assert.deepEqual(fired, []);

  // 2x speed: 0.1s real -> 0.2s sim -> 'a' fires
  assert.equal(sched.advance(0.1, 2), 1);
  assert.deepEqual(fired, ['a']);

  // Reset cancels pending 'b'
  sched.reset();
  assert.equal(sched.pendingCount, 0);
  assert.equal(sched.advance(0.5, 1), 0);
  assert.deepEqual(fired, ['a']);
});

test('FrameProfiler circular buffer reports true unclamped FPS, 1% low, and non-overlapping windows', () => {
  const profiler = new FrameProfiler(240);
  let t = 1000;
  profiler.record(t);
  // 198 frames @ 16ms + 2 spikes @ 50ms & 150ms
  for (let i = 0; i < 198; i++) {
    t += 16;
    profiler.record(t);
  }
  t += 50;
  profiler.record(t);
  t += 150;
  profiler.record(t);
  profiler.setCounters({
    drawCalls: 120,
    triangleEstimate: 90000,
    activeRigidbodies: 3,
    sleepingRigidbodies: 10,
    totalDynamicRigidbodies: 13,
    physicsStepsPerSec: 60,
    debrisCount: 5,
    gpuTimeMs: null,
    gpuBound: null,
    efficiencyTier: 0,
    governorReason: 'hold',
  });
  const snap = profiler.snapshot(t);
  assert.equal(snap.frame1PctLowFps, 10);
  assert.equal(snap.frameP99Ms, 16);
  assert.ok(snap.fps !== null && snap.fps > 55 && snap.fps < 65);

  const win = profiler.consumeWindow(t);
  assert.equal(win.stats.samples, 200);
  // Immediately consuming again starts empty (non-overlapping)
  const emptyWin = profiler.consumeWindow(t);
  assert.equal(emptyWin.stats.samples, 0);
});
