// "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the battlefield. If you can't, you lose the game." (Out of the
// Tombs; CR 614.1a, 614.11, 121.6a, 104.3, 400.3, 504.1): the replacement `emptyLibraryDrawReturn` of a permanent on the battlefield. The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const TOMB = singleFace({
  name: 'SYNTHETIC Hollow Tomb',
  manaCost: ['1', 'B'],
  types: ['enchantment'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC: if you would draw a card with an empty library, return a creature card.',
  abilities: [
    {
      kind: 'replacement',
      replacement: { kind: 'emptyLibraryDrawReturn', filter: { types: ['creature'] } },
    },
  ],
});
const bear = (name: string) =>
  singleFace({
    name,
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC vanilla',
    abilities: [],
  });
const BEAR = bear('SYNTHETIC Dead Bear');
const WOLF = bear('SYNTHETIC Dead Wolf');
const DRAW3 = 'SYNTHETIC Draw Three Gain Five';

function startOfDraw(
  seats: 2 | 3,
  library: number,
  graveyard: readonly string[],
  extra: readonly string[] = [],
) {
  let b = scenario({ seats }).define(TOMB).define(BEAR).define(WOLF);
  b = b.seat(0).battlefield(TOMB.name, ...extra);
  if (graveyard.length > 0) b = b.graveyard(...graveyard);
  if (library > 0) b = b.library('Forest', { count: library });
  for (let s = 1; s < seats; s += 1) {
    b = b.seat(s as 1 | 2).library('Plains', { count: 5 });
  }
  return b.at('end', { active: seats - 1, turn: 2 }).build();
}

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(TOMB)).toEqual([]);
  });
});

describe('the draw step with an empty library', () => {
  test.each([2, 3] as const)(
    'with two creature cards the player chooses one (%i seats)',
    (seats) => {
      const g = startOfDraw(seats, 0, [BEAR.name, WOLF.name]);
      g.advanceTo('draw', { turn: 3 });
      const d = g.state.pending;
      expect(d?.kind).toBe('chooseCards');
      g.act(0).chooseCards(WOLF.name);
      g.expect.zone(WOLF.name, 'battlefield', { seat: 0 });
      g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
      g.expect.hasLost(0, false);
      g.expect.noEvent({ kind: 'drewFromEmptyLibrary' });
      g.expect.invariants();
    },
  );

  test('with one creature card it returns with no question', () => {
    const g = startOfDraw(2, 0, [BEAR.name]);
    g.advanceTo('draw', { turn: 3 });
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
    g.expect.hasLost(0, false);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });

  test('with none, the player loses the game', () => {
    const g = startOfDraw(2, 0, []);
    g.advanceTo('draw', { turn: 3 });
    g.expect.hasLost(0);
  });

  test('a card that is not a creature card is not returned', () => {
    const g = startOfDraw(2, 0, ['Forest']);
    g.advanceTo('draw', { turn: 3 });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.hasLost(0);
  });

  test('with cards in the library it draws as usual', () => {
    const g = startOfDraw(2, 3, [BEAR.name]);
    g.advanceTo('draw', { turn: 3 });
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
  });
});

describe('a draw of a resolving spell with an empty library', () => {
  test('each of three draws returns a card, the player choosing, and the third finds none: they lose', () => {
    const g = scenario({ seats: 3 })
      .define(TOMB)
      .define(BEAR)
      .define(WOLF)
      .seat(0)
      .hand(DRAW3)
      .battlefield('Island', { count: 3 })
      .battlefield(TOMB.name)
      .graveyard(BEAR.name, WOLF.name)
      .seat(1)
      .library('Plains', { count: 5 })
      .seat(2)
      .library('Plains', { count: 5 })
      .build();
    g.act(0).cast(DRAW3, { pay: true });
    g.passAll();
    // The first draw: two candidates, so the player is asked.
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards(BEAR.name);
    // The second draw takes the one card left with no question; the third finds none.
    // The player loses; their cards leave the game with them.
    g.expect.hasLost(0);
    g.expect.invariants();
  });

  test('another player’s empty library is not replaced by it', () => {
    const g = scenario({ seats: 3 })
      .define(TOMB)
      .define(BEAR)
      .seat(0)
      .battlefield(TOMB.name)
      .graveyard(BEAR.name)
      .library('Forest', { count: 3 })
      .seat(1)
      .seat(2)
      .library('Plains', { count: 3 })
      .at('end', { active: 0, turn: 2 })
      .build();
    g.advanceTo('draw', { turn: 3 });
    // seat 1 draws from an empty library: the tomb of seat 0 does not apply, so they lose.
    g.expect.hasLost(1);
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
  });
});

describe('the synthetic fixture the other test uses', () => {
  test('exists', () => {
    expect(syntheticCard(DRAW3)).toBeDefined();
  });
});
