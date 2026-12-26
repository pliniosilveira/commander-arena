// Nardole, Resourceful Cyborg (the real card of the golden corpus): "{T}: Add {U} for each counter on Nardole. Spend this mana only to cast noncreature spells. Undying." Pins CR 106.6,
// 605.1a (mana ability) and 702.93a (undying).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const NARDOLE = real('Nardole, Resourceful Cyborg');
const SORCERY = synthetic('SYNTHETIC Sorcery', {
  types: ['sorcery'],
  manaCost: ['U', 'U'],
  power: null,
  toughness: null,
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});
const CRAB = synthetic('SYNTHETIC Crab', { manaCost: ['U', 'U'] });

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [NARDOLE, SORCERY, CRAB]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield(NARDOLE.name, { counters: { '+1/+1': 1, charge: 1 } })
    .hand(SORCERY.name, CRAB.name)
    .library('Forest');
  for (const seat of [1, 2]) b = b.seat(seat).library('Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Nardole', () => {
  test('one {U} for each counter of any kind, for noncreature spells only', () => {
    const g = game();
    g.act(0).tapForMana(NARDOLE.name);
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['U', 'U']);
    expect(g.act(0).try.cast(CRAB.name).ok).toBe(false);
    g.act(0).cast(SORCERY.name, { pay: true });
    g.passAll();
    g.expect.life(0, 41);
    g.expect.invariants();
  });
});
