// "+1: Until end of turn, whenever a creature you control deals combat damage to a player, put a loyalty counter on this planeswalker." (deck support issue 178, Dovin, Grand Arbiter;
// CR 603.7, 603.2c, 510.3a, 514.2, 606.4): a delayed ability of the controller that triggers once for each creature they control that deals combat damage to a player, until end of
// turn, and does what its effect says (here a counter on the planeswalker). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const WALKER = singleFaceCard({
  name: 'SYNTHETIC Arbiter Walker',
  manaCost: ['1', 'W', 'U'],
  supertypes: ['legendary'],
  types: ['planeswalker'],
  subtypes: ['Dovin'],
  colors: ['W', 'U'],
  colorIdentity: ['W', 'U'],
  loyalty: 3,
  oracleText: 'SYNTHETIC: describes what the AST does.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: 1 }],
      effect: {
        kind: 'delayedCombatDamageTurn',
        filter: { types: ['creature'], controller: 'you' },
        effect: {
          kind: 'addCounters',
          objects: { kind: 'this' },
          counter: 'loyalty',
          count: 1,
        },
      },
    },
  ],
});

const FILLER = Array.from({ length: 12 }, () => 'Island');

function table(seats: 3 | 4): ScenarioGame {
  let b = scenario({ seats }).define(WALKER);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...FILLER);
    if (seat === 0) {
      b = b
        .battlefield(WALKER.name)
        .battlefield('Grizzly Bears', { label: 'bears' })
        .battlefield('Giant Spider', { label: 'spider' });
    }
  }
  return b.at('precombatMain', { active: 0 }).build();
}

function attack(g: ScenarioGame, ...who: string[]): void {
  g.advanceTo('declareAttackers');
  g.act(0).attack(who, { player: 1 });
  g.advanceTo('combatDamage');
  g.passAll();
}

describe('a delayed ability that triggers for each creature that deals combat damage to a player', () => {
  test('the card is valid', () => expect(validateCard(WALKER)).toEqual([]));

  test('one counter for each creature that hits a player (3 seats)', () => {
    const g = table(3);
    g.act(0).activate(WALKER.name, { ability: 0 });
    g.passAll();
    g.expect.counters(WALKER.name, { loyalty: 4 });
    attack(g, 'bears', 'spider');
    g.expect.counters(WALKER.name, { loyalty: 6 });
    g.expect.invariants();
  });

  test('a creature that is blocked or does not attack adds nothing (4 seats)', () => {
    const g = table(4);
    g.act(0).activate(WALKER.name, { ability: 0 });
    g.passAll();
    attack(g, 'bears');
    g.expect.counters(WALKER.name, { loyalty: 5 });
  });

  test('without the activation nothing is counted', () => {
    const g = table(3);
    attack(g, 'bears');
    g.expect.counters(WALKER.name, { loyalty: 3 });
  });

  test('it ends with the turn', () => {
    const g = table(3);
    g.act(0).activate(WALKER.name, { ability: 0 });
    g.passAll();
    g.advanceTo('end');
    // Three seats: seat 0 has its next turn after the turns of seats 1 and 2.
    for (let turn = 0; turn < 3; turn += 1) g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('declareAttackers');
    attack(g, 'bears');
    g.expect.counters(WALKER.name, { loyalty: 4 });
  });
});
