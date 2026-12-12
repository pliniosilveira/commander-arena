// "~ costs {1} less to cast for each creature that died this turn." (Blood for the Blood God!): a self `costReduction` whose amount is `diedThisTurn` of any player's creature, then the
// spell exiles itself as its last instruction. Pins: CR 601.2f and 118.7a (the reduction takes generic mana only, so the colored mana stays), CR 700.4 (died: put into a graveyard from the
// battlefield, under any player's control: three seats here), CR 608.2n (the spell goes where its last instruction sends it: exile, not the graveyard). Cards are SYNTHETIC but for the
// real Lightning Bolt, Grizzly Bears and Mountain.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const FURY = 'SYNTHETIC Fury Cost'; // {8}{B}{B}{R} instant

const fury: CardDefinition = singleFace({
  name: FURY,
  manaCost: ['8', 'B', 'B', 'R'],
  types: ['instant'],
  colors: ['B', 'R'],
  colorIdentity: ['B', 'R'],
  oracleText:
    'SYNTHETIC: this spell costs {1} less to cast for each creature that died this turn. You gain 1 life. Exile this spell.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'costReduction',
        spells: { kind: 'this' },
        amount: { kind: 'diedThisTurn', types: ['creature'], controller: 'any' },
      },
    },
  ],
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        { kind: 'exile', objects: { kind: 'thisSpell' } },
      ],
    },
  },
});

/** Seat 0 holds the spell and two Bolts, and two Swamps and `mountains` Mountains; seats 1 and 2 each control a Bears. */
const build = (mountains: number): ScenarioGame =>
  scenario({ seats: 3 })
    .define(fury)
    .seat(0)
    .hand(FURY, BOLT, BOLT)
    .battlefield('Swamp', 'Swamp')
    .battlefield('Mountain', { count: mountains })
    .library('Island', 'Island')
    .seat(1)
    .battlefield(BEARS)
    .library('Island')
    .seat(2)
    .battlefield(BEARS)
    .library('Island')
    .at('precombatMain', { active: 0 })
    .build();

const castable = (g: ScenarioGame): boolean => {
  const card = g.find({ name: FURY, zone: 'hand', seat: 0 })[0];
  return getLegalActions(g.state, 0).some(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === undefined,
  );
};

/** Two Bolts kill the Bears of seats 1 and 2: two creatures died this turn, under the control of two different players. */
const killBoth = (g: ScenarioGame): void => {
  g.act(0).cast({ name: BOLT, nth: 0 }, { pay: true, targets: [{ name: BEARS, seat: 1 }] });
  g.passAll();
  g.act(0).cast({ name: BOLT, nth: 0 }, { pay: true, targets: [{ name: BEARS, seat: 2 }] });
  g.passAll();
};

describe('the card is valid', () => {
  test('the SYNTHETIC spell passes validateCard', () => {
    expect(validateCard(fury)).toEqual([]);
  });
});

describe('a spell that costs {1} less for each creature that died this turn (CR 601.2f, 700.4)', () => {
  test('with no deaths the full price of eleven mana is needed', () => {
    expect(castable(build(8))).toBe(false); // ten lands
    expect(castable(build(9))).toBe(true); // eleven lands
  });

  test('two deaths, of the creatures of two different seats, take {2} off the generic part', () => {
    // Eleven lands pay for the Bolts ({R} twice) and leave nine for {6}{B}{B}{R}.
    const g = build(9);
    killBoth(g);
    expect(castable(g)).toBe(true);
    // One land fewer is one short: the {B}{B}{R} stays whatever the reduction.
    const short = build(8);
    killBoth(short);
    expect(castable(short)).toBe(false);
  });

  test('a creature that has not died does not count: one death takes only {1} off', () => {
    const g = build(9);
    g.act(0).cast({ name: BOLT, nth: 0 }, { pay: true, targets: [{ name: BEARS, seat: 1 }] });
    g.passAll();
    // Nine lands remain after one Bolt... ten lands were left, and the price is {7}{B}{B}{R} = ten.
    expect(castable(g)).toBe(true);
    const short = build(8);
    short.act(0).cast({ name: BOLT, nth: 0 }, { pay: true, targets: [{ name: BEARS, seat: 1 }] });
    short.passAll();
    expect(castable(short)).toBe(false);
  });

  test('the spell exiles itself as it resolves (CR 608.2n)', () => {
    const g = build(9);
    killBoth(g);
    g.act(0).cast(FURY, { pay: true });
    g.passAll();
    g.expect.zone(FURY, 'exile');
    g.expect.life(0, 41);
  });
});
