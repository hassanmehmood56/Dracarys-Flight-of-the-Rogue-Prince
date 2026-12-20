import test from 'node:test';
import assert from 'node:assert/strict';
import {
  circleIntersects,
  computeFireConeHit,
  computeStepstonesDifficulty,
  computeVhagarHp,
  createInitialVhagar,
  formatBossHpLabel,
  pickNextVhagarAttack,
  shouldDropPickup,
  shouldTriggerBossPhase,
  stepStamina,
  updateHighScore,
} from './rules';

test('stepStamina drains while firing, triggers overheat at zero, and recharges when released', () => {
  const mid = stepStamina(50, 100, false, true, 1.0);
  assert.equal(mid.firing, true);
  assert.ok(mid.stamina < 50 && mid.stamina > 0);
  assert.equal(mid.overheated, false);

  const drained = stepStamina(10, 100, false, true, 1.0);
  assert.equal(drained.stamina, 0);
  assert.equal(drained.overheated, true);

  const blocked = stepStamina(12, 100, true, true, 0.2);
  assert.equal(blocked.firing, false);
  assert.equal(blocked.overheated, true);
  assert.ok(blocked.stamina > 12);

  const recovered = stepStamina(30, 100, true, false, 0.2);
  assert.equal(recovered.overheated, false);
  assert.equal(recovered.firing, false);
});

test('shouldTriggerBossPhase triggers strictly at 500 points in Stepstones', () => {
  assert.equal(shouldTriggerBossPhase(499, 'stepstones', false), false);
  assert.equal(shouldTriggerBossPhase(500, 'stepstones', false), true);
  assert.equal(shouldTriggerBossPhase(650, 'vhagar', false), false);
  assert.equal(shouldTriggerBossPhase(900, 'stepstones', true), false);
});

test('computeFireConeHit hits targets inside breath cone and rejects distant/behind targets', () => {
  assert.equal(computeFireConeHit(200, 300, 0.4, 340, 0.22, 410, 390, 26), true);
  assert.equal(computeFireConeHit(200, 300, 0, 300, 0.18, 60, 300, 20), false);
  assert.equal(computeFireConeHit(200, 300, 0, 300, 0.18, 400, 520, 20), false);
  assert.equal(computeFireConeHit(200, 300, 0, 300, 0.18, 680, 300, 20), false);
});

test('circleIntersects detects overlaps accurately', () => {
  assert.equal(circleIntersects(10, 10, 12, 20, 10, 12), true);
  assert.equal(circleIntersects(10, 10, 5, 30, 10, 5), false);
});

test('pickNextVhagarAttack returns valid boss patterns and deprioritizes immediate repeats', () => {
  const counts: Record<string, number> = { inferno: 0, lunge: 0, tempest: 0 };
  for (let i = 0; i < 60; i++) {
    const pick = pickNextVhagarAttack('inferno', 0.8, () => i / 60);
    counts[pick] += 1;
  }
  assert.ok(counts.lunge > counts.inferno);
  assert.ok(counts.tempest > counts.inferno);
});

test('computeStepstonesDifficulty scales smoothly as score climbs', () => {
  const start = computeStepstonesDifficulty(0, 0, 1);
  const late = computeStepstonesDifficulty(450, 45, 1);
  assert.ok(late.shipSpawnInterval < start.shipSpawnInterval);
  assert.ok(late.ballistaSpawnInterval < start.ballistaSpawnInterval);
  assert.ok(late.arrowVolleyCount >= start.arrowVolleyCount);
  assert.ok(late.projectileSpeedScale > start.projectileSpeedScale);
});

test('updateHighScore preserves higher previous score and flags new bests', () => {
  assert.deepEqual(updateHighScore(420, 500), { highScore: 500, isNewBest: false });
  assert.deepEqual(updateHighScore(760, 500), { highScore: 760, isNewBest: true });
});

test('Vhagar initializes at 2.5x Caraxes scale and scales HP per wave', () => {
  const v1 = createInitialVhagar(1440, 810, 1);
  const v2Hp = computeVhagarHp(2);
  assert.equal(v1.scale, 2.5);
  assert.equal(v1.hp, 1000);
  assert.ok(v2Hp > v1.maxHp);
  assert.equal(formatBossHpLabel(500, 1000), '500 / 1000 (50%)');
});

test('shouldDropPickup increases drop odds when player HP is low', () => {
  assert.equal(shouldDropPickup(() => 0.35, 1.0), false);
  assert.equal(shouldDropPickup(() => 0.35, 0.3), true);
});
