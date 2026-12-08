// "Search your library for a card, then shuffle and put that card third from the top." (Long-Term Plans; CR 701.23, 701.24b, 401.7).
// Pins: the card found is left out of the shuffle and is put third from the top of the library, so two cards of the shuffled library are above it. Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-danitha-g5.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const TUTOR = 'SYNTHETIC Buried Tutor';
const FILLER = Array.from({ length: 6 }, () => 'Plains');

describe('"shuffle and put that card third from the top" (CR 701.24b, 401.7)', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(TUTOR))).toEqual([]);
  });

  test('the card found ends third from the top, the library is one card smaller only by the card cast', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = scenario()
        .seed(seed)
        .define(syntheticCard(TUTOR))
        .seat(0)
        .hand(TUTOR)
        .battlefield('Island', { count: 2 })
        .library('Grizzly Bears', { label: 'bears' })
        .library('Forest', { label: 'forest' })
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .at('precombatMain', { active: 0, turn: 3 })
        .build();
      g.act(0).cast(TUTOR, { pay: true });
      g.passAll();
      g.act(0).chooseCards('bears');
      expect(g.state.seats[0]?.library[2]).toBe(g.id('bears'));
      g.expect.librarySize(0, 8);
      g.expect.invariants();
    }
  });

  test.each([1, 0, 2.5])('a position of %s is refused (SYNTHETIC)', (position) => {
    const card = syntheticCard(TUTOR);
    const bad = JSON.parse(JSON.stringify(card));
    bad.faces[0].spell.effect.destinations[0].position = position;
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });

  test('a position on a destination other than the library is refused (SYNTHETIC)', () => {
    const bad = JSON.parse(JSON.stringify(syntheticCard(TUTOR)));
    bad.faces[0].spell.effect.destinations[0].zone = 'hand';
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});
