// Confession Dial (the real card of the golden corpus): "When this artifact enters, surveil 3. {T}: Target legendary creature card in your graveyard gains escape until end of turn. The
// escape cost is equal to its mana cost plus exile three other cards from your graveyard." Pins CR 702.138a, 118.9 and 611.2a.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const DIAL = real('Confession Dial');
const HERO = synthetic('SYNTHETIC Hero', {
  manaCost: ['1', 'G'],
  supertypes: ['legendary'],
  colors: ['G'],
});

function game() {
  let b = scenario({ seats: 3 }).define(DIAL).define(HERO);
  b = b
    .seat(0)
    .battlefield(DIAL.name, 'Forest', 'Forest')
    .graveyard(HERO.name, 'Island', 'Plains', 'Swamp')
    .library('Forest', 'Forest');
  for (const seat of [1, 2]) b = b.seat(seat).library('Forest', 'Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Confession Dial', () => {
  test('the legendary creature card escapes for its cost and three other cards', () => {
    const g = game();
    expect(g.legalActions(0).some((a) => a.kind === 'castSpell')).toBe(false);
    g.act(0).activate(DIAL.name, { targets: [HERO.name] });
    g.passAll();
    g.act(0).cast(HERO.name, { alternative: 'escape', pay: true });
    g.passAll();
    g.expect.zone(HERO.name, 'battlefield', { seat: 0 });
    for (const name of ['Island', 'Plains', 'Swamp']) g.expect.zone(name, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('the escape ends with the turn', () => {
    const g = game();
    g.act(0).activate(DIAL.name, { targets: [HERO.name] });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.legalActions(0).some((a) => a.kind === 'castSpell')).toBe(false);
  });
});
