// The Tricky Terrain deck (issue 117), miscellaneous group, Jyoti, Moag Ancient: "When Jyoti enters, create a 1/1 green Forest Dryad land creature token for each time you've cast your
// commander from the command zone this game." Read from the real card of the golden corpus and played through applyAction (CR 903.8, 111.4, 205.3i, 305.6, 603.6a).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const JYOTI = real('Jyoti, Moag Ancient');
const FILLER = Array.from({ length: 40 }, () => 'Island');

const game = (casts: number, ownCommander = true) => {
  const b = scenario()
    .define(JYOTI)
    .seat(0)
    .library(...FILLER)
    .hand(JYOTI.name)
    .battlefield('Forest', 'Forest', 'Island', 'Island');
  if (ownCommander) b.commander('Grizzly Bears', { casts });
  return b
    .seat(1)
    .library(...FILLER)
    .commander('Giant Spider', { casts: 5 })
    .at('precombatMain', { active: 0 })
    .build();
};

const dryads = (g: ReturnType<typeof game>) =>
  g.view(0).battlefield.filter((o) => o.name !== JYOTI.name && o.types.includes('creature'));

describe('Jyoti, Moag Ancient', () => {
  test('it creates a land creature token for each cast of the commander (CR 903.8)', () => {
    const g = game(2);
    g.act(0).cast(JYOTI.name).pay();
    g.passAll();
    g.passAll();
    const tokens = dryads(g);
    expect(tokens).toHaveLength(2);
    for (const token of tokens) {
      expect(token.types).toEqual(expect.arrayContaining(['land', 'creature']));
      expect(token.subtypes).toEqual(expect.arrayContaining(['Forest', 'Dryad']));
      expect(token.colors).toEqual(['G']);
      expect(token.power).toBe(1);
      expect(token.toughness).toBe(1);
    }
    g.expect.invariants();
  });

  test('a commander never cast from the command zone gives no token', () => {
    const g = game(0);
    g.act(0).cast(JYOTI.name).pay();
    g.passAll();
    g.passAll();
    expect(dryads(g)).toHaveLength(0);
  });

  test('only the casts of its controller count, not those of an opponent (CR 903.8)', () => {
    const g = game(1);
    g.act(0).cast(JYOTI.name).pay();
    g.passAll();
    g.passAll();
    expect(dryads(g)).toHaveLength(1);
  });
});
