// "As long as ~ is tapped, you may cast spells as though they had flash." (Quicksilver, Speedster) and "As long as an opponent has cast a spell this turn, you may cast spells as
// though they had flash." (Captain Mar-Vell, Space-Born): `castAsThoughFlash` of a permanent under the conditions `thisMatches` (tapped) and `spellsCastThisTurn` with `opponent`.
// Pins: CR 601.3b (an effect may let a player cast a spell at a time they could not), CR 117.1a (sorcery timing), CR 601.2i (a spell is cast once it is on the stack), CR 102.2 (an
// opponent is any other player, at any seat count), CR 611.3a (a static ability's condition). The cards are SYNTHETIC, defined in this file.
import { describe, expect, test } from 'vitest';
import { type Action, getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SPEEDSTER = 'SYNTHETIC Tapped Speedster';
const WARDEN = 'SYNTHETIC Cosmic Warden';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

const speedster = singleFaceCard({
  name: SPEEDSTER,
  manaCost: ['3', 'U', 'R'],
  types: ['creature'],
  subtypes: ['Mutant'],
  colors: ['U', 'R'],
  colorIdentity: ['U', 'R'],
  power: 3,
  toughness: 4,
  oracleText:
    'As long as SYNTHETIC Tapped Speedster is tapped, you may cast spells as though they had flash.',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'castAsThoughFlash', spells: { controller: 'you' } },
      condition: { kind: 'thisMatches', filter: { tapped: true } },
    },
  ],
});

const warden = singleFaceCard({
  name: WARDEN,
  manaCost: ['4', 'W'],
  types: ['creature'],
  subtypes: ['Soldier'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 4,
  toughness: 4,
  oracleText:
    'As long as an opponent has cast a spell this turn, you may cast spells as though they had flash.',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'castAsThoughFlash', spells: { controller: 'you' } },
      condition: { kind: 'spellsCastThisTurn', atLeast: 1, opponent: true },
    },
  ],
});

const castable = (g: ScenarioGame, seat: number, name: string): boolean => {
  const id = g.id({ name, zone: 'hand', seat });
  return getLegalActions(g.state, seat).some(
    (a: Action) => a.kind === 'castSpell' && a.object === id,
  );
};

describe('the cards are valid', () => {
  test.each([speedster, warden])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('"As long as ~ is tapped, you may cast spells as though they had flash"', () => {
  const board = (tapped: boolean) =>
    scenario()
      .define(speedster)
      .seat(0)
      .hand(BEARS)
      .battlefield(SPEEDSTER, { tapped })
      .battlefield('Forest', { count: 4 })
      .seat(1)
      .at('upkeep', { active: 1, priority: 0 })
      .build();

  test('tapped, a creature spell may be cast in the opponent upkeep', () => {
    expect(castable(board(true), 0, BEARS)).toBe(true);
  });

  test('untapped, it may not', () => {
    expect(castable(board(false), 0, BEARS)).toBe(false);
  });

  test('the spell is cast and resolves at that time', () => {
    const g = board(true);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });
});

describe('"As long as an opponent has cast a spell this turn, you may cast spells as though they had flash"', () => {
  /** Seat 1 is active in its main phase; it casts a Bolt at itself unless `cast` is false; then seat 0 (with the warden) may act. */
  const board = (seats: 2 | 3, opponentCasts: 'none' | 1 | 2) => {
    const b = scenario({ seats })
      .define(warden)
      .seat(0)
      .hand(BEARS)
      .battlefield(WARDEN)
      .battlefield('Forest', { count: 4 })
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .seat(1);
    const built = (seats === 3 ? b.seat(2).hand(BOLT).battlefield('Mountain') : b)
      .at('precombatMain', { active: 1 })
      .build();
    if (opponentCasts === 1 || opponentCasts === 2) {
      built.act(1).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
      built.passAll();
    }
    return built;
  };

  test('before any opponent has cast a spell it may not be used', () => {
    const g = board(2, 'none');
    g.pass();
    expect(castable(g, 0, BEARS)).toBe(false);
  });

  test('after an opponent has cast a spell, a creature spell may be cast at instant speed', () => {
    const g = board(2, 1);
    g.pass();
    expect(g.deciding).toBe(0);
    expect(castable(g, 0, BEARS)).toBe(true);
  });

  test('its own controller casting a spell does not count', () => {
    const g = scenario()
      .define(warden)
      .seat(0)
      .hand(BEARS, BOLT)
      .battlefield(WARDEN)
      .battlefield('Mountain')
      .battlefield('Forest', { count: 4 })
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
    // the Bear is still a creature spell at a time with a spell on the stack: it needs the permission, which seat 0's own cast does not give
    expect(castable(g, 0, BEARS)).toBe(false);
  });

  test('any opponent counts at three seats', () => {
    const g = scenario({ seats: 3 })
      .define(warden)
      .seat(0)
      .hand(BEARS)
      .battlefield(WARDEN)
      .battlefield('Forest', { count: 4 })
      .seat(1)
      .seat(2)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 2 })
      .build();
    g.act(2).cast(BOLT, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.pass();
    expect(castable(g, 0, BEARS)).toBe(true);
  });
});
