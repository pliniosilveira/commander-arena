// Mycosynth Lattice: its REAL Oracle text through the grammar with no override, played through applyAction. Every permanent is an artifact, everything is colorless in every zone and every
// player spends mana as though it were of any color (CR 105.2, 613.1d, 613.1e, 609.4b).
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const LATTICE = real('Mycosynth Lattice');
const BOLT = spell('Red Bolt', 'This spell deals 3 damage to any target.', '{R}');
const BEAR = creature('Bear', '', 2, 2, '{G}');
const CARDS = [LATTICE, BOLT, BEAR];

const [HAND, YARD, DECK, AWAY] = ['Hand', 'Yard', 'Deck', 'Away'].map((n) =>
  creature(n, '', 2, 2, '{G}'),
) as [
  ReturnType<typeof creature>,
  ReturnType<typeof creature>,
  ReturnType<typeof creature>,
  ReturnType<typeof creature>,
];

describe('Mycosynth Lattice', () => {
  test('permanents are colorless artifacts, and cards in every zone are colorless', () => {
    const g = table([...CARDS, HAND, YARD, DECK, AWAY], (b) =>
      b
        .seat(0)
        .battlefield(LATTICE.name, BEAR.name)
        .hand(HAND.name)
        .graveyard(YARD.name)
        .library(DECK.name)
        .seat(2)
        .hand(BOLT.name)
        .exile(AWAY.name),
    );
    for (const card of [BEAR, HAND, YARD, DECK, AWAY, BOLT]) {
      g.expect.derived(card.name, { colors: [] });
    }
    g.expect.derived(BEAR.name, { types: ['artifact', 'creature'] });
  });

  test('every player, not only its controller, spends any mana for a colored symbol', () => {
    const g = table(
      CARDS,
      (b) => b.seat(0).battlefield(LATTICE.name).seat(2).hand(BOLT.name).battlefield('Plains'),
      3,
      2,
    );
    g.act(2).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    settle(g);
    expect(g.state.seats[1]?.life).toBe(37);
  });

  test('without it the red spell needs red mana', () => {
    const g = table(CARDS, (b) => b.seat(2).hand(BOLT.name).battlefield('Plains'), 3, 2);
    expect(() => g.act(2).cast(BOLT.name, { targets: [{ player: 1 }], pay: true })).toThrow();
  });
});
