// Approach of the Second Sun (deck 20 Ways to Win, group 8): "If this spell was cast from your hand and you've cast another spell named ~ this game, you win the game. Otherwise, put ~
// into its owner's library seventh from the top and you gain 7 life." (SYNTHETIC Twin Sun, src/cards/fixtures/synthetic-second-sun.ts).
// Pins: CR 601.2i (the record of the spells cast this game, by name), CR 400.7 (a card that changes zones is a new object: casting it again is "another spell"), CR 707.10 (a copy is
// not cast), CR 401.7 (put into a library Nth from the top, or on the bottom when it has fewer cards), CR 608.2n (a spell's own instruction moves it as it resolves), CR 104.2b (win the game).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SUN = 'SYNTHETIC Twin Sun';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;

function build(
  extra: (b: Builder) => void = () => {},
  opponent: (b: Builder) => void = () => {},
  library = LIBRARY,
) {
  const b = scenario()
    .seat(0)
    .library(...library)
    .battlefield('Plains', { count: 24 });
  extra(b);
  b.seat(1).library(...LIBRARY);
  opponent(b);
  return b.at('precombatMain', { active: 0 }).build();
}

type Game = ReturnType<typeof build>;

const sunInLibrary = (g: Game) => g.id({ name: SUN, zone: 'library', seat: 0 });

describe('the card is valid', () => {
  test(SUN, () => {
    expect(validateCard(syntheticCard(SUN))).toEqual([]);
  });
});

describe('the first cast: no other spell of the name was cast (CR 601.2i)', () => {
  test('it goes seventh from the top of its owner’s library and its caster gains 7 life (CR 401.7)', () => {
    const g = build((b) => b.hand(SUN));
    g.act(0).cast(SUN, { pay: true });
    g.passAll();
    g.expect.life(0, 47);
    g.expect.zone(SUN, 'library', { seat: 0, count: 1 });
    expect(g.state.seats[0]?.library[6]).toBe(sunInLibrary(g));
    g.expect.librarySize(0, 13);
    expect(g.state.result).toBeNull();
    g.expect.invariants();
  });

  test('a library of fewer than seven cards: it goes on the bottom (CR 401.7)', () => {
    const g = build((b) => b.hand(SUN), () => {}, ['Island', 'Island', 'Island']);
    g.act(0).cast(SUN, { pay: true });
    g.passAll();
    g.expect.librarySize(0, 4);
    expect(g.state.seats[0]?.library[3]).toBe(sunInLibrary(g));
  });
});

describe('the second cast from the hand wins the game (CR 601.2i, 104.2b)', () => {
  test('two copies of the card in hand: the second cast wins', () => {
    const g = build((b) => b.hand(SUN, { label: 'first' }).hand(SUN, { label: 'second' }));
    g.act(0).cast('first', { pay: true });
    g.passAll();
    g.expect.life(0, 47);
    expect(g.state.result).toBeNull();
    g.act(0).cast('second', { pay: true });
    g.passAll();
    g.expect.gameOver({ win: 0 });
    g.expect.life(0, 47);
  });

  test('a first spell that was countered still counts: the record is made as it is cast (CR 601.2i)', () => {
    const g = build(
      (b) => b.hand(SUN, { label: 'first' }).hand(SUN, { label: 'second' }),
      (b) => b.battlefield('Island', { count: 4 }).hand('Counterspell'),
    );
    g.act(0).cast('first', { pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', { pay: true, targets: [{ name: SUN, zone: 'stack', seat: 0 }] });
    g.passAll();
    g.expect.zone(SUN, 'graveyard', { seat: 0, count: 1 });
    g.act(0).cast('second', { pay: true });
    g.passAll();
    g.expect.gameOver({ win: 0 });
  });

  test('a spell the opponent cast with that name does not count', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Plains', { count: 12 })
      .hand(SUN)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains', { count: 12 })
      .hand(SUN)
      .at('precombatMain', { active: 1 })
      .build();
    // The opponent casts theirs on their own turn (it goes into their library), then it is the caster's turn.
    g.act(1).cast(SUN, { pay: true });
    g.passAll();
    g.advanceTo('upkeep');
    g.advanceTo('precombatMain');
    g.expect.step('precombatMain', { active: 0 });
    g.act(0).cast(SUN, { pay: true });
    g.passAll();
    expect(g.state.result).toBeNull();
    g.expect.life(0, 47);
  });
});
