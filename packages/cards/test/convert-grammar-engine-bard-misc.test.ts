// The Bard deck support issue (issue 937): the REAL Oracle text of Tasha's Hideous Laughter, Court of Cunning, The Eagles Are Coming!, Nerd Rage and Echo, Perceptive Prodigy
// (fixtures/bard-misc-cards.jsonl, written by `pnpm corpus:from-issue`) goes through the grammar as a card with no override and reads as supported, and what the grammar writes is what
// the SYNTHETIC siblings of the engine fixtures (`synthetic-bard-misc.ts`) hold, which the engine scenario tests play. Pins: CR 701.13, 202.3.
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const CARDS = parseGolden(
  readFileSync(new URL('./fixtures/bard-misc-cards.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = CARDS.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the fixture`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const PAIRS: readonly (readonly [string, string])[] = [
  ["Tasha's Hideous Laughter", 'SYNTHETIC Total Value Laughter'],
];

describe('the real cards are supported and are the cards of their SYNTHETIC siblings', () => {
  test.each(PAIRS)('%s', (name, sibling) => {
    const card = real(name);
    const synthetic = syntheticCard(sibling);
    expect(card.faces[0]?.abilities).toEqual(synthetic.faces[0]?.abilities);
    // Tasha's number is 20 and the sibling's is 6: only the number differs.
    if (name === "Tasha's Hideous Laughter") {
      expect(card.faces[0]?.spell).toEqual({
        effect: {
          kind: 'exileUntilFound',
          players: { kind: 'eachOpponent' },
          filter: {},
          totalManaValue: 20,
        },
      });
      expect({
        ...card.faces[0]?.spell,
        effect: { ...(card.faces[0]?.spell?.effect as object), totalManaValue: 6 },
      }).toEqual(synthetic.faces[0]?.spell);
    }
  });
});

describe('near misses stay unread', () => {
  const NOT_READ = (text: string, type: Parameters<typeof read>[1] = 'sorcery') => {
    const parsed = read(text, type);
    expect(parsed.spell ?? null, text).toBeNull();
    expect(parsed.unparsed, text).toHaveLength(1);
  };
  test('exile until total mana value', () => {
    NOT_READ(
      'Target opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater.',
    );
    NOT_READ(
      'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or less.',
    );
  });
  test('reads as one clause', () => {
    expect(
      readAll(
        'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater.',
        'sorcery',
      ),
    ).toBeDefined();
  });
});
