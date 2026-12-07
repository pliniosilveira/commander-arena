// The coin-counting wordings (Ral Zarek, Squee's Revenge; CR 705.2, 500.7): read through the whole pipeline.
import { describe, expect, test } from 'vitest';
import { read } from './parser-p5-helpers';

describe('coin counts', () => {
  test('flip several coins and read the tally', () => {
    expect(
      read('Flip five coins. If you win all the flips, draw a card.', 'instant').unparsed,
    ).toEqual([]);
    expect(read('Flip five coins. Draw two cards for each flip.', 'instant').unparsed).toEqual([]);
  });

  test('a chosen number bounds the flips', () => {
    expect(
      read(
        'Choose a number. Flip a coin that many times or until you lose a flip, whichever comes first. If you win all the flips, draw two cards for each flip.',
        'instant',
      ).unparsed,
    ).toEqual([]);
  });

  test('the tally is refused before any flip', () => {
    expect(
      read('If you win all the flips, draw a card.', 'instant').unparsed.length,
    ).toBeGreaterThan(0);
  });
});

describe('Yusri wordings', () => {
  const YUSRI =
    'Whenever ~ attacks, choose a number between 1 and 5. Flip that many coins. For each flip you win, draw a card. For each flip you lose, ~ deals 2 damage to you. If you won five flips this way, you may cast spells from your hand this turn without paying their mana costs.';

  test('the whole ability is read', () => {
    expect(read(YUSRI, 'creature').unparsed).toEqual([]);
  });

  test('the tally sentences are refused before any flip', () => {
    expect(read('For each flip you win, draw a card.', 'instant').unparsed.length).toBeGreaterThan(
      0,
    );
    expect(
      read('If you won five flips this way, you gain 1 life.', 'instant').unparsed.length,
    ).toBeGreaterThan(0);
  });
});
