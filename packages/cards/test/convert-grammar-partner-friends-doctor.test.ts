// "Partner—Friends forever" and "Doctor's companion" (CR 702.124i, 702.124m): deck-construction lines with no effect in a game, read by the grammar as keywords so that the card is supported;
// `validate/partner.ts` pairs the commanders. SYNTHETIC cards; the Oracle wording is that of reports/families.json.
import { validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

describe('the grammar reads the lines', () => {
  test.each([
    ['Partner—Friends forever', 'partnerFriendsForever'],
    ['Friends forever', 'partnerFriendsForever'],
    ['Doctor’s companion', 'doctorsCompanion'],
    ["Doctor's companion", 'doctorsCompanion'],
  ])('%s is the keyword %s', (text, kind) => {
    const { abilities, unparsed } = readAll(text, 'creature');
    expect(unparsed).toEqual([]);
    expect(abilities).toEqual([{ kind: 'keyword', keyword: { kind } }]);
  });

  test('a card with each is supported and valid', () => {
    const friend = parsed(
      'SYNTHETIC Parsed Friend',
      'Legendary Creature — Human',
      'Partner—Friends forever\nWhen ~ enters, you gain 1 life.',
      { manaCost: '{1}{G}', colors: ['G'], power: '2', toughness: '2' },
    );
    const companion = parsed(
      'SYNTHETIC Parsed Companion',
      'Legendary Creature — Human',
      'Doctor’s companion',
      { manaCost: '{1}{W}', colors: ['W'], power: '2', toughness: '2' },
    );
    expect(validateCard(friend)).toEqual([]);
    expect(validateCard(companion)).toEqual([]);
  });

  test.each([
    'Partner—Friends forever.',
    'Partner—Friends',
    'Partner—Friends forever, flying',
    'Friends forever 2',
    'Doctor’s companion.',
    'Doctor’s companions',
    'Doctors companion',
    'Doctor’s companion, flying',
  ])('%s stays unread', (text) => {
    dropped(text, 'creature');
  });
});
