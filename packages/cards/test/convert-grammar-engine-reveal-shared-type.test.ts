// "Reveal the top card of your library. If it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. If you
// don't cast it, put it on the bottom of your library." read through the grammar and played through applyAction (issue 137, Descendants' Path; CR 701.20a, 205.3m, 608.2g).
// SYNTHETIC card; the wording is that of the real card with the name replaced by ~.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // {1}{G}, 2/2 Bear
const ELVES = 'Llanowar Elves'; // {G}, 1/1 Elf Druid
const ANGEL = 'Serra Angel'; // 4/4 Angel

/** Whether the card named `name` is on the bottom of seat 0's library. */
function onBottom(g: ScenarioGame, name: string): boolean {
  const library = g.state.seats[0]?.library ?? [];
  const last = library[library.length - 1];
  return g.find({ name, zone: 'library', seat: 0 }).some((o) => o.id === last);
}

describe('"At the beginning of your upkeep, reveal the top card of your library. If it\'s a creature card that shares a creature type with a creature you control, ..."', () => {
  const path = parsed(
    'SYNTHETIC Parsed Path',
    'Enchantment',
    "At the beginning of your upkeep, reveal the top card of your library. If it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. If you don't cast it, put it on the bottom of your library.",
    { manaCost: '{3}{G}' },
  );

  /** Upkeep of seat 0 with the Path and a Bear in play (so a Bears card shares a type); the library is `library`. */
  function upkeep(library: readonly string[]) {
    const g = scenario()
      .define(path)
      .seat(0)
      .battlefield(path.name, BEARS)
      .library(...library)
      .seat(1)
      .library('Mountain', 'Mountain', 'Mountain')
      .build();
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll(); // the trigger resolves
    return g;
  }

  test('a creature card sharing a type with my creature may be cast free', () => {
    const g = upkeep([BEARS, 'Mountain', 'Forest']);
    g.act(0).accept();
    g.expect.stack([BEARS]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('declined: it goes to the bottom of the library, not the hand', () => {
    const g = upkeep([BEARS, 'Mountain', 'Forest']);
    g.act(0).decline();
    expect(onBottom(g, BEARS)).toBe(true);
    expect(g.find({ name: BEARS, zone: 'hand', seat: 0 })).toHaveLength(0);
  });

  test('a creature card sharing no type is not offered and goes to the bottom', () => {
    const g = upkeep([ANGEL, 'Mountain', 'Forest']);
    g.expect.pending('priority', 0);
    expect(onBottom(g, ANGEL)).toBe(true);
  });

  test('a card that is not a creature card is not offered either', () => {
    const g = upkeep(['Lightning Bolt', ELVES, 'Forest']);
    g.expect.pending('priority', 0);
    expect(onBottom(g, 'Lightning Bolt')).toBe(true);
  });
});
