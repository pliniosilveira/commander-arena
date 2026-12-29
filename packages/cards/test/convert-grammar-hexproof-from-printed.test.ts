// Printed "hexproof from <quality>" keywords (Knight of Malice, Sporeweb Weaver, General Ferrous Rokiric, Sphinx of the Guildpact; CR 702.11d, 702.11f, 105.2a, 105.2b),
// SYNTHETIC creatures with the real wordings. The scenario tests of the engine's targeting are in packages/engine/test/scenario-xx-hexproof-from-printed.test.ts.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const keywords = (text: string): unknown[] => {
  const card = parsed('SYNTHETIC Parsed Hexproof', 'Creature — Elf', text, {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '2',
    toughness: '2',
  }) as CardDefinition;
  expect(validateCard(card)).toEqual([]);
  return (card.faces[0]?.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [a.keyword] : []));
};

describe('hexproof from a quality as a printed keyword', () => {
  test('a color', () => {
    expect(keywords('Hexproof from black')).toEqual([{ kind: 'hexproofFrom', colors: ['B'] }]);
  });

  test('two colors, in a list with other keywords', () => {
    expect(keywords('Reach, hexproof from blue and from red')).toEqual([
      { kind: 'reach' },
      { kind: 'hexproofFrom', colors: ['U', 'R'] },
    ]);
  });

  test('monocolored', () => {
    expect(keywords('Flying, hexproof from monocolored')).toEqual([
      { kind: 'flying' },
      { kind: 'hexproofFrom', colors: [], monocolored: true },
    ]);
  });

  test('multicolored', () => {
    expect(keywords('Flying, hexproof from multicolored')).toEqual([
      { kind: 'flying' },
      { kind: 'hexproofFrom', colors: [], multicolored: true },
    ]);
  });

  test('plain hexproof stays hexproof', () => {
    expect(keywords('Hexproof')).toEqual([{ kind: 'hexproof' }]);
  });
});

describe('other qualities stay unread, whole', () => {
  test.each([
    'Hexproof from artifacts',
    'Hexproof from everything',
    'Hexproof from',
    'Hexproof from red and',
    'Hexproof from nonblack',
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});
