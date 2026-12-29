// "Its owner shuffles it into their library" (CR 108.3, 701.24, 111.7): "Choose target artifact or enchantment. Its owner shuffles it into their library." (Deglamer, Unravel the Aether),
// "{U}: This creature's owner shuffles it into their library." (Cerulean Sphinx), "At the beginning of the end step, this creature's owner shuffles it into their library." (Lightning
// Shrieker, Blitz Hellion), "{6}, Sacrifice this creature: Choose target creature or planeswalker an opponent controls. Its owner shuffles it into their library." (Living Library).
// SYNTHETIC cards with the real wordings, played through applyAction.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const DEGLAMER = parsed(
  'SYNTHETIC Parsed Deglamer',
  'Instant',
  'Choose target artifact or enchantment. Its owner shuffles it into their library.',
  { manaCost: '{2}{G}', colors: ['G'] },
);
const SPHINX = parsed(
  'SYNTHETIC Parsed Sphinx',
  'Creature — Sphinx',
  "Flying\n{U}: This creature's owner shuffles it into their library.",
  { manaCost: '{3}{U}', colors: ['U'], power: '2', toughness: '3' },
);
const SHRIEKER = parsed(
  'SYNTHETIC Parsed Shrieker',
  'Creature — Elemental',
  "Flying, trample, haste\nAt the beginning of the end step, this creature's owner shuffles it into their library.",
  { manaCost: '{2}{R}', colors: ['R'], power: '3', toughness: '2' },
);
const LIBRARY = parsed(
  'SYNTHETIC Parsed Living Library',
  'Creature — Spirit',
  '{6}, Sacrifice this creature: Choose target creature or planeswalker an opponent controls. Its owner shuffles it into their library.',
  { manaCost: '{4}{U}', colors: ['U'], power: '4', toughness: '4' },
);

describe('the cards are valid', () => {
  test.each([DEGLAMER, SPHINX, SHRIEKER, LIBRARY])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    'Choose target artifact or enchantment. Its owner shuffles it into their library, then draws a card.',
    'Choose target artifact or enchantment. Its controller shuffles it into their library.',
    "Target artifact's controller shuffles it into their library.",
    "{U}: This creature's controller shuffles it into their library.",
    "{U}: This creature's owner shuffles another creature into their library.",
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

describe('in a game', () => {
  test("the spell shuffles the opponent's enchantment into the opponent's library", () => {
    const g = scenario()
      .define(DEGLAMER)
      .seat(0)
      .hand(DEGLAMER.name)
      .battlefield('Forest', { count: 3 })
      .library('Forest', 'Forest')
      .seat(1)
      .battlefield('Sol Ring', { label: 'ring' })
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(DEGLAMER.name, { pay: true, targets: [{ name: 'Sol Ring' }] });
    g.passAll();
    g.expect.zone('Sol Ring', 'library');
    g.expect.librarySize(1, 3);
    g.expect.librarySize(0, 2);
    g.expect.invariants();
  });

  test('the Sphinx shuffles itself into its owner library', () => {
    const g = scenario()
      .define(SPHINX)
      .seat(0)
      .battlefield(SPHINX.name, { label: 'sphinx' })
      .battlefield('Island')
      .library('Island', 'Island')
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(SPHINX.name, { pay: true });
    g.passAll();
    g.expect.zone(SPHINX.name, 'library');
    g.expect.librarySize(0, 3);
    g.expect.invariants();
  });

  test('the Shrieker goes back to the library at the beginning of the end step', () => {
    const g = scenario()
      .define(SHRIEKER)
      .seat(0)
      .battlefield(SHRIEKER.name)
      .library('Mountain', 'Mountain')
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(SHRIEKER.name, 'library');
    g.expect.invariants();
  });
});
