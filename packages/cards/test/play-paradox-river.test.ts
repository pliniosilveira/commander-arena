// River Song (the real card of the golden corpus): "You draw cards from the bottom of your library rather than the top. Whenever an opponent scries, surveils, or searches their library,
// put a +1/+1 counter on River Song. Then River Song deals damage to that player equal to its power." Pins CR 121.1, 701.22, 701.23, 701.25 and the ruling of 2023-10-13.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const RIVER = real('River Song');
const spell = (name: string, effect: unknown) =>
  synthetic(name, {
    types: ['sorcery'],
    manaCost: ['U'],
    power: null,
    toughness: null,
    spell: { effect },
  } as never);
const SCRY = spell('SYNTHETIC Glance', { kind: 'scry', player: { kind: 'you' }, count: 1 });
const SEARCH = spell('SYNTHETIC Seek', {
  kind: 'search',
  player: { kind: 'you' },
  filter: {},
  max: 1,
  destinations: [{ zone: 'hand', count: 1 }],
  reveal: false,
  shuffle: true,
});
const DRAW = spell('SYNTHETIC Draw', { kind: 'draw', player: { kind: 'you' }, count: 1 });

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [RIVER, SCRY, SEARCH, DRAW]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield(RIVER.name, 'Island')
    .hand(DRAW.name)
    .library('Plains', 'Mountain', 'Swamp');
  b = b.seat(1).battlefield('Island').hand(SCRY.name).library('Forest', 'Forest');
  b = b.seat(2).battlefield('Island').hand(SCRY.name).library('Forest', 'Forest');
  return b.at('precombatMain', { active: 1 }).build();
}

const power = (g: ReturnType<typeof game>) =>
  getView(g.state, 0).battlefield.find((p) => p.name === RIVER.name)?.power;

describe('River Song', () => {
  test('grows and hits the player who scried', () => {
    const g = game();
    const before = power(g) ?? 0;
    g.act(1).cast(SCRY.name, { pay: true });
    g.passAll();
    g.act(1).arrange({ top: ['Forest[0]'] });
    g.passAll();
    expect(power(g)).toBe(before + 1);
    expect(g.state.seats[1]?.life).toBe(40 - (before + 1));
    expect(g.state.seats[2]?.life).toBe(40);
    g.expect.invariants();
  });

  test('a search of their library counts too', () => {
    let b = scenario({ seats: 3 });
    for (const c of [RIVER, SEARCH]) b = b.define(c);
    b = b.seat(0).battlefield(RIVER.name).library('Forest');
    b = b.seat(1).battlefield('Island').hand(SEARCH.name).library('Forest');
    b = b.seat(2).library('Forest');
    const g = b.at('precombatMain', { active: 1 }).build();
    g.act(1).cast(SEARCH.name, { pay: true });
    g.passAll();
    g.act(1).chooseCards('Forest');
    g.passAll();
    expect(g.state.seats[1]?.life).toBeLessThan(40);
  });

  test('its controller draws the bottom card', () => {
    let b = scenario({ seats: 3 });
    for (const c of [RIVER, DRAW]) b = b.define(c);
    b = b
      .seat(0)
      .battlefield(RIVER.name, 'Island')
      .hand(DRAW.name)
      .library('Plains', 'Mountain', 'Swamp');
    b = b.seat(1).library('Forest');
    b = b.seat(2).library('Forest');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(DRAW.name, { pay: true });
    g.passAll();
    g.expect.zone('Swamp', 'hand');
    g.expect.zone('Plains', 'library');
  });
});
