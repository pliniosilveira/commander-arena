// "Whenever an opponent attacks one or more planeswalkers you control, draw a card." (Mila, Crafty Companion's trigger; CR 508.1b, 508.6, 603.2c; rule numbers unchecked, the CR text was
// not available): once for each declaration in which a creature was declared as attacking a planeswalker the controller controls, however many creatures attack; an attack on the
// controller as a player, on another player's planeswalker or by the controller does not trigger it. The card is the SYNTHETIC "Walker Guard", written to the AST the parser lowers.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const GUARD = 'SYNTHETIC Walker Guard';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const guard = singleFaceCard({
  name: GUARD,
  manaCost: ['2', 'B'],
  types: ['enchantment'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Whenever an opponent attacks one or more planeswalkers you control, draw a card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attackBatch', who: 'opponent', atLeast: 1, attackedPlaneswalkers: true },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});

const table = () => {
  const g = scenario({ seats: 3 })
    .seat(0)
    .define(guard)
    .library(...LIBRARY)
    .battlefield(GUARD, WALKER)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, HAWK)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
};

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(guard)).toEqual([]);
  });

  test('it is about the attacks of an opponent and does not go with attackedYou', () => {
    const withTrigger = (extra: object) =>
      validateCard({
        ...guard,
        faces: [
          {
            ...guard.faces[0],
            abilities: [
              {
                kind: 'triggered',
                trigger: {
                  kind: 'attackBatch',
                  who: 'opponent',
                  atLeast: 1,
                  attackedPlaneswalkers: true,
                  ...extra,
                },
                effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
              },
            ],
          },
        ],
      } as unknown as typeof guard);
    for (const extra of [{ attackedYou: true }, { who: 'you' }, { eachAttackedPlayer: true }]) {
      expect(
        withTrigger(extra)
          .map((i) => i.message)
          .join('\n'),
      ).toMatch(/attackedPlaneswalkers/);
    }
  });
});

describe('"Whenever an opponent attacks one or more planeswalkers you control"', () => {
  test('an attack on a planeswalker of the controller triggers it once, however many attack', () => {
    const g = table();
    g.act(1).declareAttackers([
      { attacker: BEARS, target: WALKER },
      { attacker: HAWK, target: WALKER },
    ]);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
  });

  test('an attack on the controller as a player does not trigger it', () => {
    const g = table();
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 0 } }]);
    expect(g.state.stack).toHaveLength(0);
  });

  test('an attack on the controller and on their planeswalker at once is one trigger', () => {
    const g = table();
    g.act(1).declareAttackers([
      { attacker: BEARS, target: { player: 0 } },
      { attacker: HAWK, target: WALKER },
    ]);
    expect(g.state.stack).toHaveLength(1);
  });

  test('an attack on the other player as a player does not trigger it', () => {
    const g = table();
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    expect(g.state.stack).toHaveLength(0);
  });
});
