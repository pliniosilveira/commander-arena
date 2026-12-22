// "Whenever one or more loyalty counters are removed from ~, she deals that much damage to target opponent or planeswalker." (Chandra, Fire Artisan shape): a `countersRemoved`
// trigger whose effect reads `triggerDamage`, the number of counters that instance of removing took off.
// Pins: CR 120.3c (damage to a planeswalker removes that many loyalty counters, never more than it has), CR 510.2 (combat damage is dealt at once, so the counters it removes come off at
// once and the trigger triggers once for the total, the ruling of 2019-05-03), CR 606.4 and 602.2b (a loyalty cost removes counters), CR 603.10a and 113.7a (with all her counters gone
// she is in the graveyard and still deals the damage, as she last was on the battlefield), CR 115.1 ("target opponent or planeswalker", any planeswalker). Three seats; the card is
// SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const ARTISAN = 'SYNTHETIC Fire Walker';
const OTHER = 'SYNTHETIC Other Walker';

const walker = (name: string, abilities: readonly Ability[]) =>
  singleFace({
    name,
    manaCost: ['2', 'R', 'R'],
    supertypes: ['legendary'],
    types: ['planeswalker'],
    subtypes: [name === ARTISAN ? 'Chandra' : 'Ajani'],
    colors: ['R'],
    colorIdentity: ['R'],
    loyalty: 4,
    oracleText: 'test',
    abilities,
  });

const artisan = walker(ARTISAN, [
  {
    kind: 'triggered',
    trigger: { kind: 'countersRemoved', what: { kind: 'this' }, counter: 'loyalty' },
    targets: [
      {
        id: 't1',
        what: { kind: 'playerOrObject', player: 'opponent', filter: { types: ['planeswalker'] } },
      },
    ],
    effect: {
      kind: 'dealDamage',
      amount: { kind: 'triggerDamage' },
      to: { kind: 'target', id: 't1' },
    },
  },
  {
    kind: 'activated',
    cost: [{ kind: 'loyalty', change: 1 }],
    effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
  },
  {
    kind: 'activated',
    cost: [{ kind: 'loyalty', change: -2 }],
    effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
  },
  {
    kind: 'activated',
    cost: [{ kind: 'loyalty', change: -4 }],
    effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
  },
]);

const other = walker(OTHER, [
  {
    kind: 'activated',
    cost: [{ kind: 'loyalty', change: 1 }],
    effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
  },
]);

const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const FILLER = Array.from({ length: 10 }, () => 'Mountain');

/** Seat 0 has the walker; seat 1 has creatures, seat 2 a planeswalker of its own. `active` takes the turn. */
const table = (active: 0 | 1, loyalty = 4) =>
  scenario({ seats: 3 })
    .define(artisan)
    .define(other)
    .seat(0)
    .library(...FILLER)
    .battlefield(ARTISAN, { counters: { loyalty } })
    .hand('Lightning Bolt')
    .battlefield('Mountain')
    .seat(1)
    .library(...FILLER)
    .battlefield(BEARS, GOBLIN)
    .hand('Lightning Bolt')
    .battlefield('Mountain')
    .seat(2)
    .library(...FILLER)
    .battlefield(OTHER)
    .at('precombatMain', { active })
    .build();

describe('loyalty counters removed: she deals that much damage', () => {
  test('the card is valid', () => {
    expect(validateCard(artisan)).toEqual([]);
  });

  test('a [+1] removes nothing: no trigger', () => {
    const g = table(0);
    g.act(0).activate(ARTISAN, { ability: 1 });
    g.expect.counters(ARTISAN, { loyalty: 5 });
    expect(g.state.stack).toHaveLength(1);
  });

  test('a [-2] loyalty cost removes two counters: 2 damage to the opponent she targets, here the third seat', () => {
    const g = table(0);
    g.act(0).activate(ARTISAN, { ability: 2 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 38);
    g.expect.life(1, 40);
  });

  test('she may target a planeswalker, here one of an opponent', () => {
    const g = table(0);
    g.act(0).activate(ARTISAN, { ability: 2 });
    g.act(0).chooseTargets(OTHER);
    g.passAll();
    g.expect.counters(OTHER, { loyalty: 2 });
  });

  test('a [-4] with four counters: she is gone and still deals 4 (CR 603.10a, last known information)', () => {
    const g = table(0);
    g.act(0).activate(ARTISAN, { ability: 3 });
    g.expect.zone(ARTISAN, 'graveyard');
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 36);
  });

  test('3 damage from a spell removes 3 counters: 3 damage', () => {
    const g = table(1);
    g.act(1).cast('Lightning Bolt', { targets: [ARTISAN], pay: true });
    g.passAll();
    g.expect.counters(ARTISAN, { loyalty: 1 });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 37);
  });

  test('damage over her loyalty removes only the counters she has: 2 damage from 2 counters', () => {
    const g = table(1, 2);
    g.act(1).cast('Lightning Bolt', { targets: [ARTISAN], pay: true });
    g.passAll();
    g.expect.zone(ARTISAN, 'graveyard');
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 38);
  });

  test('two creatures deal combat damage to her at once: one trigger, for the total (CR 510.2)', () => {
    const g = table(1, 5);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([
      { attacker: BEARS, target: ARTISAN },
      { attacker: GOBLIN, target: ARTISAN },
    ]);
    g.advanceTo('combatDamage');
    g.expect.counters(ARTISAN, { loyalty: 2 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.expect.life(1, 37);
    expect(g.state.stack).toHaveLength(0);
  });
});
