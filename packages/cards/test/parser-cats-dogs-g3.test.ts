// The Raining Cats and Dogs deck, group 3: Alms Collector's draw replacement (CR 614.1a, 614.11, 121.2) and Jinnie Fay's choice of tokens (CR 614.1a, 614.5, 616.1). The lines are the
// real Oracle text of the acceptance cards of the golden corpus, read through the whole pipeline; the others are near misses the grammar must not read. The engine runs what is lowered
// in packages/engine/test/scenario-xx-cats-dogs-g3.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read } from './parser-p5-helpers';

const token = (name: string, power: number, toughness: number, keyword: string) => ({
  kind: 'custom',
  definition: {
    name,
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: [name],
    colors: ['G'],
    power,
    toughness,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [{ kind: 'keyword', keyword: { kind: keyword } }],
  },
});

describe('"If an opponent would draw two or more cards, instead you and that player each draw a card."', () => {
  test('the real line: the engine drawSplit', () => {
    expect(
      read(
        'If an opponent would draw two or more cards, instead you and that player each draw a card.',
        'creature',
      ).abilities,
    ).toEqual([{ kind: 'replacement', replacement: { kind: 'drawSplit' } }]);
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      'If an opponent would draw three or more cards, instead you and that player each draw a card.',
      'If a player would draw two or more cards, instead you and that player each draw a card.',
      'If an opponent would draw two or more cards, instead that player draws a card.',
      'If an opponent would draw two or more cards, instead you and that player each draw two cards.',
    ]) {
      expect(read(text, 'creature').abilities, text).toEqual([]);
      expect(dropped(text, 'creature'), text).toBeDefined();
    }
  });
});

describe('"If you would create one or more tokens, you may instead create that many ... or that many ..."', () => {
  test('the real line: tokensInstead in either mode with the Cat and the Dog', () => {
    expect(
      read(
        'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'tokensInstead',
          what: { token: true },
          mode: 'either',
          tokens: [token('Cat', 2, 2, 'haste'), token('Dog', 3, 1, 'vigilance')],
        },
      },
    ]);
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste.',
      'If you would create one or more tokens, instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
      'If an opponent would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
      'If you would create one or more tokens, you may instead create two 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
    ]) {
      expect(read(text, 'creature').abilities, text).toEqual([]);
      expect(dropped(text, 'creature'), text).toBeDefined();
    }
  });
});
