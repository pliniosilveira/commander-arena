// Krav & Regna deck (issue 1058): Dark Tutelage's wording, imported through the grammar (never a fixture), played through applyAction. The card name starts with "SYNTHETIC"; the
// text is the real card's, taken from the golden corpus.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const TUTELAGE = parsed(
  'SYNTHETIC Parsed Tutelage',
  'Enchantment',
  'At the beginning of your upkeep, reveal the top card of your library and put that card into your hand. You lose life equal to its mana value.',
  { manaCost: '{2}{B}', colors: ['B'] },
);

describe('Dark Tutelage: reveal the top card, put that card into your hand, lose life equal to its mana value', () => {
  // Seat 2's turn is ending, so the next upkeep is seat 0's (CR 503.1a); three seats, so no rule may assume one opponent.
  const game = (top: string) =>
    scenario({ seats: 3 })
      .define(TUTELAGE)
      .seat(0)
      .life(20)
      .battlefield(TUTELAGE.name)
      .library(top, ...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('endOfCombat', { active: 2 })
      .build();
  const toUpkeep = (g: ScenarioGame) => {
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
  };

  test('the card goes to your hand and you lose life equal to its mana value (CR 202.3)', () => {
    // Serra Angel is {3}{W}{W}: mana value 5.
    const g = game('Serra Angel');
    toUpkeep(g);
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.life(0, 15);
    g.expect.life(1, 20);
    g.expect.life(2, 20);
    g.expect.invariants();
  });

  test('a land has mana value 0: you lose no life', () => {
    const g = game('Forest');
    toUpkeep(g);
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.life(0, 20);
  });
});
