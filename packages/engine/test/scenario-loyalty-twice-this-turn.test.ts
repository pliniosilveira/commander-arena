// "Whenever one or more creatures you control deal combat damage to a player, you may return one of them to its owner's hand. If you do, you may activate loyalty abilities of ~ twice
// this turn rather than only once." (Kaito, Dancing Shadow shape): a `combatDamageBatch` trigger, a `moveToZone` to the hand of a `choose` among the creatures that dealt the damage
// (`fromTriggerSources`), and `loyaltyTimesThisTurn` (the permanent with the ability may have its loyalty abilities activated twice this turn).
// Pins: CR 603.2c (one trigger for the batch), CR 606.3 (the limit of one loyalty activation a turn for each permanent), CR 606.4 (each activation pays its cost), CR 608.2c ("if you do"),
// and the rulings of 2023-02-04 on Kaito, Dancing Shadow (one ability twice or two abilities; the permission is not additive). Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const KAITO = 'SYNTHETIC Dancing Walker';
const kaito: CardDefinition = singleFace({
  name: KAITO,
  manaCost: ['2', 'U', 'B'],
  supertypes: ['legendary'],
  types: ['planeswalker'],
  subtypes: ['Kaito'],
  colors: ['U', 'B'],
  colorIdentity: ['U', 'B'],
  loyalty: 3,
  oracleText:
    "Whenever one or more creatures you control deal combat damage to a player, you may return one of them to its owner's hand. If you do, you may activate loyalty abilities of ~ twice this turn rather than only once.\n+1: You gain 1 life.\n0: Draw a card.",
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'combatDamageBatch',
        what: { types: ['creature'], controller: 'you' },
        to: 'player',
      },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'may',
            effect: {
              kind: 'moveToZone',
              objects: { kind: 'choose', filter: { controller: 'you' }, fromTriggerSources: true },
              to: 'hand',
            },
          },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'loyaltyTimesThisTurn', times: 2 },
          },
        ],
      },
    } as Ability,
    {
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: 1 }],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      timing: 'sorcery',
    } as Ability,
    {
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: 0 }],
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      timing: 'sorcery',
    } as Ability,
  ],
});

const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const FILLER = Array.from({ length: 10 }, () => 'Island');

const table = () =>
  scenario({ seats: 3 })
    .define(kaito)
    .seat(0)
    .library(...FILLER)
    .battlefield(KAITO, BEARS, GOBLIN)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

/** Seat 0 attacks seat 1 with the Bears and seat 2 with the Goblin, and the damage is dealt. */
const attack = (g: ReturnType<typeof table>) => {
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([
    { attacker: BEARS, target: { player: 1 } },
    { attacker: GOBLIN, target: { player: 2 } },
  ]);
  g.advanceTo('combatDamage');
};

describe('return one of the creatures that dealt the damage; if you do, two loyalty activations this turn', () => {
  test('the card is valid', () => {
    expect(validateCard(kaito)).toEqual([]);
  });

  test('without the trigger a second loyalty activation is refused', () => {
    const g = table();
    g.act(0).activate(KAITO, { ability: 1 });
    g.passAll();
    g.expect.illegal(0, { activate: KAITO, ability: 2 });
  });

  test('a creature returned: two activations, one ability twice; a third is refused', () => {
    const g = table();
    attack(g);
    // One trigger for each player dealt damage (CR 603.2c); the first returns the creature of its batch, the second is declined.
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).activate(KAITO, { ability: 1 });
    g.passAll();
    g.act(0).activate(KAITO, { ability: 1 });
    g.passAll();
    g.expect.counters(KAITO, { loyalty: 5 });
    g.expect.illegal(0, { activate: KAITO, ability: 2 });
  });

  test('declined: only once', () => {
    const g = table();
    attack(g);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).activate(KAITO, { ability: 1 });
    g.passAll();
    g.expect.illegal(0, { activate: KAITO, ability: 2 });
  });

  test('two triggers, a creature returned each time: still twice, not more (not additive)', () => {
    const g = table();
    attack(g);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(GOBLIN, 'hand', { seat: 0 });
    g.advanceTo('postcombatMain');
    g.act(0).activate(KAITO, { ability: 1 });
    g.passAll();
    g.act(0).activate(KAITO, { ability: 2 });
    g.passAll();
    g.expect.illegal(0, { activate: KAITO, ability: 1 });
  });

  test('the permission ends with the turn', () => {
    const g = table();
    attack(g);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    g.act(0).activate(KAITO, { ability: 1 });
    g.passAll();
    g.expect.illegal(0, { activate: KAITO, ability: 2 });
  });
});
