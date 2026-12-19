// The cards of the "cast" group of the Kellan, the Kid deck (issue 1148), read from the golden corpus and played. Surge of Brilliance: "Paradox — Draw a card for each spell you've
// cast this turn from anywhere other than your hand." with foretell; CR 601.2a (a spell is cast from the zone its card was in), CR 702.143a (Foretell), and the card's ruling: cast
// from exile, it counts itself.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SURGE = real('Surge of Brilliance');
const LIB = Array.from({ length: 8 }, () => 'Island');

describe('Surge of Brilliance', () => {
  test('lowers the paradox count to the spells cast this turn not from the hand', () => {
    expect(SURGE.faces[0]?.spell?.effect).toMatchObject({
      kind: 'draw',
      count: { kind: 'spellsCastThisTurn', notFromHand: true },
    });
  });

  function table() {
    return scenario()
      .define(SURGE)
      .seat(0)
      .library(...LIB)
      .hand(SURGE.name)
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  }

  test('cast from the hand on its own it draws nothing', () => {
    const g = table();
    g.act(0).cast(SURGE.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });

  test('foretold and cast from exile on a later turn, it counts itself and draws one', () => {
    const g = table();
    g.act(0).foretell(SURGE.name, { pay: true });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(SURGE.name, { alternative: 'foretell', pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(before + 1);
  });
});
