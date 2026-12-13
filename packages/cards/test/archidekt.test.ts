/**
 * Archidekt answers read as decks (issue 308): the deck keeps the name its owner wrote, and a page of an owner's listing gives the decks
 * and whether another page follows. Answers are SYNTHETIC, shaped like Archidekt's `/api/decks/<id>/` and `/api/decks/v3/` answers.
 */
import { describe, expect, test } from 'vitest';
import {
  archidektDeckFromApi,
  archidektFolderFromApi,
  archidektListingFromApi,
} from '../src/index';

const card = (name: string, categories: string[], quantity = 1) => ({
  quantity,
  categories,
  card: { oracleCard: { name }, edition: { editioncode: 'cmm' }, collectorNumber: '1' },
});

describe('archidektDeckFromApi', () => {
  test('keeps the whole name, " - " included, and writes the commander and the main deck', () => {
    const deck = archidektDeckFromApi(5, {
      name: 'Vravra - Vraska',
      categories: [{ name: 'Maybeboard', includedInDeck: false }],
      cards: [
        card('Vraska, Golgari Queen', ['Commander']),
        card('Forest', ['Land'], 30),
        card('Llanowar Elves', ['Maybeboard']),
      ],
    });
    if (typeof deck === 'string') throw new Error(deck);
    expect(deck.name).toBe('Vravra - Vraska');
    expect(deck.text).toBe(
      'Commander\n1x Vraska, Golgari Queen (cmm) 1\n\nMainboard\n30x Forest (cmm) 1',
    );
    expect(deck.cards).toBe(31);
  });

  test('the first category decides whether a card is in the deck, as on Archidekt', () => {
    const answer = {
      name: 'Spirits',
      categories: [
        { name: 'Spirits', includedInDeck: true },
        { name: 'Maybeboard', includedInDeck: false },
        { name: 'Sideboard', includedInDeck: true },
        { name: 'Tokens', includedInDeck: true },
      ],
      cards: [
        card('Commander Card', ['Commander']),
        // Filed under Spirits and only tagged Maybeboard, Sideboard or Tokens: Archidekt counts these in the deck.
        card('Tagged Maybe', ['Spirits', 'Maybeboard', 'Removal']),
        card('Tagged Side', ['Spirits', 'Sideboard']),
        card('Tagged Token', ['Spirits', 'Tokens']),
        // Filed under Maybeboard or Sideboard: left out, whatever else it is tagged.
        card('Maybe Card', ['Maybeboard', 'Spirits']),
        card('Side Card', ['Sideboard', 'Draw']),
      ],
    };
    for (const precon of [false, true]) {
      const deck = archidektDeckFromApi(1, answer, { precon });
      if (typeof deck === 'string') throw new Error(deck);
      expect(deck.text).toContain('Tagged Maybe');
      expect(deck.text).toContain('Tagged Side');
      expect(deck.text).toContain('Tagged Token');
      expect(deck.text).not.toMatch(/Maybe Card|Side Card/);
      expect(deck.cards).toBe(4);
    }
  });
});

test("a category named Tokens is left out only when Archidekt says it is not in the deck, for a player's deck and a ready-made one", () => {
  const answerWith = (tokensIncluded: boolean) => ({
    name: 'Tokens matter',
    categories: [
      { name: 'Tokens', includedInDeck: tokensIncluded },
      { name: 'Maybeboard', includedInDeck: false },
      // Set to count in the deck; a Commander deck still never plays its sideboard.
      { name: 'Sideboard', includedInDeck: true },
    ],
    cards: [
      card('Commander Card', ['Commander']),
      card('Token Maker', ['Tokens']),
      card('Maybe Card', ['Maybeboard']),
      card('Side Card', ['Sideboard']),
    ],
  });
  for (const options of [{ precon: false }, {}]) {
    const counted = archidektDeckFromApi(1, answerWith(true), options);
    const flagged = archidektDeckFromApi(1, answerWith(false), options);
    if (typeof counted === 'string' || typeof flagged === 'string') throw new Error('no deck');
    // A real card filed under Tokens (a token maker of a precon) stays in the deck.
    expect(counted.text).toContain('Token Maker');
    expect(counted.text).not.toMatch(/Maybe Card|Side Card/);
    expect(counted.cards).toBe(2);
    expect(flagged.text).not.toContain('Token Maker');
    expect(flagged.cards).toBe(1);
  }
});

describe('archidektListingFromApi', () => {
  test('reads the decks of a page and whether another follows; a private deck or a broken entry is left out', () => {
    const page = archidektListingFromApi({
      count: 4,
      next: 'https://archidekt.com/api/decks/v3/?ownerUsername=someone&page=2',
      results: [
        { id: 11, name: 'First', private: false },
        { id: 12, name: 'Hidden', private: true },
        { id: 'x', name: 'Broken' },
        { id: 13, name: '  ' },
        { id: 14, name: 'Evil\n@everyone' },
      ],
    });
    expect(page).toEqual({
      decks: [
        { id: 11, name: 'First' },
        { id: 14, name: 'Evil @ everyone' },
      ],
      more: true,
    });
    expect(archidektListingFromApi({ next: null, results: [] })).toEqual({
      decks: [],
      more: false,
    });
  });

  test('an unknown player or a strange answer is a message', () => {
    expect(
      archidektListingFromApi({
        count: -1,
        next: null,
        results: [],
        message: 'No username `x` was found',
      }),
    ).toBe('No username `x` was found');
    expect(archidektListingFromApi(null)).toMatch(/not an object/);
    expect(archidektListingFromApi({ results: 3 })).toMatch(/no list of decks/);
  });
});

describe('archidektFolderFromApi', () => {
  test('reads the name, the public decks and subfolders, and whether another page follows', () => {
    expect(
      archidektFolderFromApi({
        id: 3,
        name: 'Home',
        private: false,
        subfolders: [
          { id: 4, name: 'Paper', private: false },
          { id: 5, name: 'Secret', private: true },
        ],
        decks: [
          { id: 11, name: 'One', private: false },
          { id: 12, name: 'Hidden', private: true },
        ],
        count: 2,
        next: null,
      }),
    ).toEqual({
      name: 'Home',
      decks: [{ id: 11, name: 'One' }],
      subfolders: [{ id: 4, name: 'Paper' }],
      more: false,
    });
  });

  test('a missing or private folder, or a strange answer, is a message', () => {
    expect(archidektFolderFromApi({ error: 'Folder matching query does not exist.' })).toBe(
      'Folder matching query does not exist.',
    );
    expect(archidektFolderFromApi({ name: 'x', private: true, decks: [] })).toBe(
      'the folder is private',
    );
    expect(archidektFolderFromApi({ name: 'x' })).toMatch(/no list of decks/);
    expect(archidektFolderFromApi(7)).toMatch(/not an object/);
  });
});
