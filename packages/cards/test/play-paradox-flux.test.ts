// Impending Flux (the real card of the golden corpus): "Paradox — Impending Flux deals X damage to each opponent and each creature they control, where X is 1 plus the number of spells
// you've cast from anywhere other than your hand this turn. Foretell {1}{R}{R}". Pins CR 601.2a, 702.143a (Foretell) and the ruling that it counts itself when cast from exile.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const FLUX = real('Impending Flux');
const OX = synthetic('SYNTHETIC Ox', { toughness: 9 });

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [FLUX, OX]) b = b.define(c);
  b = b
    .seat(0)
    .hand(FLUX.name)
    .battlefield(OX.name, 'Mountain', 'Mountain', 'Mountain')
    .library('Island', 'Island', 'Island', 'Island');
  for (const seat of [1, 2]) {
    b = b.seat(seat).battlefield(OX.name).library('Island', 'Island', 'Island');
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Impending Flux', () => {
  test('from the hand it counts no spell: 1 damage to each opponent and their creatures, none to mine', () => {
    const g = game();
    g.act(0).cast(FLUX.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    for (const seat of [1, 2]) g.expect.life(seat, 39);
    g.expect.invariants();
  });

  test('foretold and cast from exile it counts itself: 2 damage', () => {
    const g = game();
    g.act(0).foretell(FLUX.name, { pay: true });
    g.advanceTo('precombatMain', { turn: 6 });
    g.act(0).cast(FLUX.name, { alternative: 'foretell', pay: true });
    g.passAll();
    for (const seat of [1, 2]) g.expect.life(seat, 38);
    g.expect.invariants();
  });
});
