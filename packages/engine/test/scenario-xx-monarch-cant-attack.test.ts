// Queen Mother Ramonda (Wakanda Forever deck): "As long as you're the monarch, creatures with power 2 or less can't attack you." A `cantAttackYou` static ability of a group, for the player
// only (no planeswalkers), that works only while its condition holds.
// Pins: CR 508.1a (a creature that can't attack a player is not declared attacking them), CR 725.1 (the monarch is one player, now), CR 604.1 and 611.3a (a static ability with a condition
// works only while it holds), CR 613.1f (power is the one the layers give, read as attackers are declared), CR 506.3 ("you" only: another player or a planeswalker may still be attacked)
// and "you" with several opponents: only the controller of the permanent is protected.
// Cards: the SYNTHETIC "Monarch Warden" of this file, the SYNTHETIC Vanilla Planeswalker and the real Grizzly Bears (2/2), Healer's Hawk (1/1), Serra Angel (4/4).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const WARDEN = 'SYNTHETIC Monarch Warden';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";
const GIANT = 'Serra Angel';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const warden = singleFaceCard({
  name: WARDEN,
  manaCost: ['2', 'W'],
  types: ['creature'],
  subtypes: ['Human', 'Noble'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 4,
  oracleText: "As long as you're the monarch, creatures with power 2 or less can't attack you.",
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'cantAttackYou',
        creatures: { types: ['creature'], power: { cmp: 'atMost', value: 2 } },
      },
      condition: {
        kind: 'playerHasDesignation',
        player: { kind: 'you' },
        designation: 'monarch',
      },
    },
  ],
});

/** Seat 2's turn at its precombat main phase; seat 0 has the Warden and a planeswalker, seat 1 is the third player; `monarch` holds the designation. */
const board = (monarch: number | null) =>
  scenario({ seats: 3 })
    .seat(0)
    .define(warden)
    .library(...LIBRARY)
    .battlefield(WARDEN, WALKER)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS, HAWK, GIANT)
    .at('precombatMain', { active: 2, ...(monarch === null ? {} : { monarch }) })
    .build();

describe('"As long as you\'re the monarch, creatures with power 2 or less can\'t attack you."', () => {
  test('the card is valid', () => {
    expect(validateCard(warden)).toEqual([]);
  });

  test('while its controller is the monarch the small creatures cannot attack them; the big one can', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(2).try.declareAttackers([{ attacker: BEARS, target: { player: 0 } }]).ok).toBe(
      false,
    );
    expect(g.act(2).try.declareAttackers([{ attacker: HAWK, target: { player: 0 } }]).ok).toBe(
      false,
    );
    expect(g.act(2).try.declareAttackers([{ attacker: GIANT, target: { player: 0 } }]).ok).toBe(
      true,
    );
  });

  test('only its controller is protected: the small creatures may attack the third player (CR 508.1)', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(2).try.declareAttackers([{ attacker: BEARS, target: { player: 1 } }]).ok).toBe(
      true,
    );
  });

  test("it bars the player only, not the controller's planeswalker (CR 506.3)", () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(2).try.declareAttackers([{ attacker: BEARS, target: WALKER }]).ok).toBe(true);
  });

  test('when somebody else is the monarch, or nobody, it restricts nothing', () => {
    for (const monarch of [1, null]) {
      const g = board(monarch);
      g.advanceTo('declareAttackers', { attack: false });
      expect(g.act(2).try.declareAttackers([{ attacker: BEARS, target: { player: 0 } }]).ok).toBe(
        true,
      );
    }
  });
});

describe('"As long as ~ is untapped, creatures with power 2 or less can\'t attack you." (any condition of a static ability, CR 604.1, 611.3a)', () => {
  const sentry = singleFaceCard({
    name: 'SYNTHETIC Untapped Sentry',
    manaCost: ['2'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 4,
    oracleText: "As long as ~ is untapped, creatures with power 2 or less can't attack you.",
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'cantAttackYou',
          creatures: { types: ['creature'], power: { cmp: 'atMost', value: 2 } },
        },
        condition: { kind: 'thisMatches', filter: { tapped: false } },
      },
    ],
  });
  const table = (tapped: boolean) =>
    scenario({ seats: 3 })
      .seat(0)
      .define(sentry)
      .library(...LIBRARY)
      .battlefield('SYNTHETIC Untapped Sentry', { tapped })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 2 })
      .build();

  test('it holds while the sentry is untapped and stops when it is tapped', () => {
    const untapped = table(false);
    untapped.advanceTo('declareAttackers', { attack: false });
    expect(
      untapped.act(2).try.declareAttackers([{ attacker: BEARS, target: { player: 0 } }]).ok,
    ).toBe(false);
    const tapped = table(true);
    tapped.advanceTo('declareAttackers', { attack: false });
    expect(
      tapped.act(2).try.declareAttackers([{ attacker: BEARS, target: { player: 0 } }]).ok,
    ).toBe(true);
  });
});
