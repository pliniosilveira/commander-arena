// King Solomon's Frogs (Wakanda Forever deck): "When this artifact enters, if you cast it, for each opponent, exile up to one target permanent that player controls with mana value 3 or
// greater. For each permanent exiled this way, its controller draws a card." A slot that takes at most one target for each opponent (`onePerOpponent`) with a mana value in the filter,
// then a draw for the controller of each permanent exiled.
// Pins: CR 115.1 and 601.2c (at most one target for each opponent, "up to one" may choose none), CR 202.3 (mana value, read for a permanent on the battlefield), CR 608.2c and 608.2h (each controller of an exiled permanent draws, as it was as it left),
// CR 109.4 and "for each opponent" with three players: every opponent gets their own target.
// Cards: the SYNTHETIC "Frog Idol" of this file and the real Serra Angel (mana value 5), Giant Spider (4), Grizzly Bears (2), Llanowar Elves (1).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const IDOL = 'SYNTHETIC Frog Idol';
const ANGEL = 'Serra Angel';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const idol = singleFaceCard({
  name: IDOL,
  manaCost: ['1'],
  types: ['artifact'],
  supertypes: ['legendary'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'When ~ enters, if you cast it, for each opponent, exile up to one target permanent that player controls with mana value 3 or greater. For each permanent exiled this way, its controller draws a card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      interveningIf: { kind: 'wasCast' },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'battlefield',
              controller: 'opponent',
              manaValue: { cmp: 'atLeast', value: 3 },
            },
          },
          onePerOpponent: true,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exile', objects: { kind: 'target', id: 't1' } },
          {
            kind: 'draw',
            player: { kind: 'controllerOf', of: { kind: 'target', id: 't1' } },
            count: 1,
          },
        ],
      },
    },
  ],
});

const board = (): ScenarioGame =>
  scenario({ seats: 3 })
    .seat(0)
    .define(idol)
    .library(...LIBRARY)
    .hand(IDOL)
    .battlefield('Island')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(ANGEL, BEARS, 'Forest')
    .seat(2)
    .library(...LIBRARY)
    .battlefield(ELVES, BEARS)
    .at('precombatMain', { active: 0 })
    .build();

/** The artifact is cast and resolves; its trigger needs targets. */
const toTargets = (g: ScenarioGame): void => {
  g.act(0).cast(IDOL, { pay: true });
  g.passAll();
  g.expect.pending('targets', 0);
};

describe('"for each opponent, exile up to one target permanent that player controls with mana value 3 or greater"', () => {
  test('the card is valid', () => {
    expect(validateCard(idol)).toEqual([]);
  });

  test('a permanent of mana value 3 or more is exiled and its controller draws; the opponent with none is untouched', () => {
    const g = board();
    toTargets(g);
    // Seat 1's only legal target is the Angel (the Bears and the land have a lower mana value, CR 202.3); seat 2 has none.
    g.act(0).chooseTargets(ANGEL);
    g.passAll();
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 0);
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('"up to one": choosing no target exiles nothing and nobody draws', () => {
    const g = board();
    toTargets(g);
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.handSize(1, 0);
  });

  test('a permanent of mana value 2 is not a legal target', () => {
    const g = board();
    toTargets(g);
    expect(() => g.act(0).chooseTargets({ name: BEARS, seat: 1 })).toThrow();
  });

  test('each opponent has a target of their own: two permanents are exiled and both controllers draw', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(idol)
      .library(...LIBRARY)
      .hand(IDOL)
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ANGEL)
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Giant Spider')
      .at('precombatMain', { active: 0 })
      .build();
    toTargets(g);
    g.act(0).chooseTargets(ANGEL, 'Giant Spider');
    g.passAll();
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.zone('Giant Spider', 'exile', { seat: 2 });
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 1);
  });

  test('two targets for one opponent are refused (CR 601.2c: at most one for each opponent)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(idol)
      .library(...LIBRARY)
      .hand(IDOL)
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ANGEL, 'Giant Spider')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    toTargets(g);
    expect(() => g.act(0).chooseTargets(ANGEL, 'Giant Spider')).toThrow();
  });
});
