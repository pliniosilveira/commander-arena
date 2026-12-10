// "Your opponents can't gain life this turn." (`playerCantGainLife`, issue 895, Atarka's Command).
// Pins: CR 119.7 (a player who can't gain life gains none), CR 611.2a (a one-shot effect with a duration lasts until end of turn), CR 614.12 order is not involved.
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-hashaton-g2.ts, synthetic-life-gain.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SOUR = 'SYNTHETIC Sour Moment'; // your opponents can't gain life this turn
const MEND = 'SYNTHETIC Mend'; // gain 3 life
const MEND_A = 'SYNTHETIC Mend[1]';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the card is valid', () => {
  test(SOUR, () => {
    expect(validateCard(syntheticCard(SOUR))).toEqual([]);
  });
});

// Seat 1 has the turn, so seat 0 answers with the instant.
const table = () =>
  scenario()
    .seat(0)
    .library(...LIBRARY)
    .hand(SOUR)
    .battlefield('Mountain')
    .life(20)
    .seat(1)
    .library(...LIBRARY)
    .life(20)
    .hand(MEND, MEND, MEND)
    .battlefield('Plains', 'Plains')
    .at('precombatMain', { active: 1 });

describe('"Your opponents can\'t gain life this turn" (CR 119.7, 611.2a)', () => {
  test('an opponent gains no life for the rest of the turn, in response and afterwards', () => {
    const g = table().build();
    g.act(1).cast(MEND_A, { pay: true });
    g.act(1).pass();
    g.act(0).cast(SOUR, { pay: true });
    g.passAll();
    g.expect.life(1, 20);
    g.act(1).cast(MEND_A, { pay: true });
    g.passAll();
    g.expect.life(1, 20);
    expect(g.events.filter((e) => e.kind === 'lifeGained')).toEqual([]);
  });

  test('a gain before it resolves still happened, and the effect ends with the turn', () => {
    const g = table().build();
    g.act(1).cast(MEND_A, { pay: true });
    g.passAll();
    g.expect.life(1, 23);
    g.act(1).pass();
    g.act(0).cast(SOUR, { pay: true });
    g.passAll();
    g.act(1).cast(MEND_A, { pay: true });
    g.passAll();
    g.expect.life(1, 23);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast(MEND, { pay: true });
    g.passAll();
    g.expect.life(1, 26);
  });
});
