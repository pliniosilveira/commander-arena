// Outlast (CR 702.107a): "Outlast [cost]" means "[Cost], {T}: Put a +1/+1 counter on this creature. Activate only as a sorcery." The card is SYNTHETIC
// (src/cards/fixtures/synthetic-keywords.ts). Pins: CR 702.107a (the cost, the tap, the counter), CR 602.5d (sorcery timing), CR 302.6 (the creature's own {T}).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const OUTLASTER = 'SYNTHETIC Outlaster'; // 1/1, Outlast {1}

describe('Outlast {1}', () => {
  const build = (step: 'precombatMain' | 'beginningOfCombat' = 'precombatMain') =>
    scenario()
      .seat(0)
      .battlefield(OUTLASTER, 'Mountain', 'Mountain')
      .seat(1)
      .library('Plains')
      .at(step, { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(OUTLASTER))).toEqual([]);
  });

  test('the mana is paid, the creature taps and a +1/+1 counter is put on it', () => {
    const g = build();
    g.act(0).activate(OUTLASTER, { pay: true });
    g.expect.tapped({ name: 'Mountain', zone: 'battlefield', nth: 0 });
    g.expect.tapped({ name: OUTLASTER, zone: 'battlefield' });
    g.passAll();
    g.expect.counters(OUTLASTER, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('"Activate only as a sorcery" (CR 702.107a, 602.5d): not outside the main phase', () => {
    const g = build('beginningOfCombat');
    expect(() => g.act(0).activate(OUTLASTER, { pay: true })).toThrow();
  });

  test('the creature is tapped by the cost, so it cannot do it twice (CR 702.107a)', () => {
    const g = build();
    g.act(0).activate(OUTLASTER, { pay: true });
    g.passAll();
    expect(() => g.act(0).activate(OUTLASTER, { pay: true })).toThrow();
  });
});
