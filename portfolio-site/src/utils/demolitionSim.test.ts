import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SETTLEMENT_SEEDS,
  applyDemolitionStrike,
  calculateSettlementIntegrity,
  countCollapsedBuildings,
  createSettlementState,
} from './demolitionSim.ts';

test('all settlement seeds produce parcel-safe non-overlapping building footprints', () => {
  for (const seed of SETTLEMENT_SEEDS) {
    const state = createSettlementState(seed.id);
    assert.ok(state.buildings.length >= 5, `${seed.id} should have at least 5 structures`);
    assert.equal(calculateSettlementIntegrity(state.buildings), 100);

    for (let i = 0; i < state.buildings.length; i++) {
      for (let j = i + 1; j < state.buildings.length; j++) {
        const a = state.buildings[i];
        const b = state.buildings[j];
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        const minClearance = (Math.max(a.width, a.depth) + Math.max(b.width, b.depth)) * 0.55;
        assert.ok(
          dist >= minClearance,
          `Overlap detected in ${seed.id} between ${a.id} and ${b.id} (dist=${dist.toFixed(2)})`
        );
      }
    }
  }
});

test('precision cutter applies high weak-point bonus and collapses weak-point targets cleanly', () => {
  const initial = createSettlementState('harbor-quay');
  const target = initial.buildings.find((b) => b.hasWeakPoint);
  assert.ok(target);

  const strike = applyDemolitionStrike(initial, target.id, 'precision-cutter');
  assert.deepEqual(strike.affectedBuildingIds, [target.id]);
  assert.ok(strike.totalDamageDealt >= 100);
  assert.equal(strike.nextState.strikesUsed, 1);
  assert.ok(calculateSettlementIntegrity(strike.nextState.buildings) < 100);
});

test('explosive charge deals splash damage to adjacent buildings within blast radius', () => {
  const initial = createSettlementState('old-town');
  // ot-hall (5.2, -3.2) and ot-mill-ne (8.6, -0.4) are ~4.4m apart (< 6.2m radius)
  const strike = applyDemolitionStrike(initial, 'ot-hall', 'explosive-charge');
  assert.ok(strike.affectedBuildingIds.includes('ot-hall'));
  assert.ok(
    strike.affectedBuildingIds.includes('ot-mill-ne'),
    'Neighboring mill within blast radius should receive splash damage'
  );
  assert.equal(strike.nextState.energySpent, 2);
});

test('striking an already collapsed building is a safe no-op', () => {
  let state = createSettlementState('harbor-quay');
  const cottage = state.buildings.find((b) => b.id === 'hq-cottage-a')!;
  // Two wrecking strikes guarantee collapse on 75 HP cottage
  state = applyDemolitionStrike(state, cottage.id, 'wrecking-strike').nextState;
  state = applyDemolitionStrike(state, cottage.id, 'wrecking-strike').nextState;
  assert.equal(countCollapsedBuildings(state.buildings), 1);

  const noop = applyDemolitionStrike(state, cottage.id, 'wrecking-strike');
  assert.equal(noop.affectedBuildingIds.length, 0);
  assert.equal(noop.nextState.strikesUsed, state.strikesUsed);
});
