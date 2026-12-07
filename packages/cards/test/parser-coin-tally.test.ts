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

describe('one token for each flip won', () => {
  test('Mirror March is read whole', () => {
    expect(
      read(
        "Whenever a nontoken creature you control enters, flip a coin until you lose a flip. For each flip you won, create a token that's a copy of that creature. Those tokens gain haste. Exile them at the beginning of the next end step.",
        'enchantment',
      ).unparsed,
    ).toEqual([]);
  });

  test('the count is refused before any flip', () => {
    expect(
      read(
        "Whenever a nontoken creature you control enters, for each flip you won, create a token that's a copy of that creature.",
        'enchantment',
      ).unparsed.length,
    ).toBeGreaterThan(0);
  });
});

describe('flip until you lose or choose to stop', () => {
  const GAMBIT =
    'Flip a coin until you lose a flip or choose to stop flipping. If you lose a flip, ~ has no effect. If you win one or more flips, ~ deals 3 damage to target creature. If you win two or more flips, ~ deals 6 damage to each opponent. If you win three or more flips, draw nine cards and untap all lands you control.';

  test('Fiery Gambit is read whole', () => {
    expect(read(GAMBIT, 'sorcery').unparsed).toEqual([]);
  });

  test('"has no effect" with no flip before it is refused', () => {
    expect(read('If you lose a flip, ~ has no effect.', 'sorcery').unparsed.length).toBeGreaterThan(
      0,
    );
  });
});

describe('Sakashima the Impostor wording', () => {
  const SAKASHIMA =
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it\'s legendary in addition to its other types, and it has "{2}{U}{U}: Return ~ to its owner\'s hand at the beginning of the next end step."';

  test('the whole replacement is read', () => {
    expect(read(SAKASHIMA, 'creature').unparsed).toEqual([]);
  });
});
