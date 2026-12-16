// "When you control no Islands, sacrifice ~." (Skeleton Ship, Seasinger, Pirate Ship and the other Island-bound creatures; CR 603.8): a state trigger on the controller's permanents, true when the count is zero. SYNTHETIC cards; the wording is that of reports/families.json.
import { validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const SHIP = parsed(
  'SYNTHETIC Island Ship',
  'Creature — Fish',
  'When you control no Islands, sacrifice ~.\n{T}: ~ deals 1 damage to any target.',
  { manaCost: '{2}{U}', colors: ['U'], power: '2', toughness: '2' },
);

describe('the grammar reads the line', () => {
  test('the sentence is a state trigger whose condition is "no Islands"', () => {
    const { abilities, unparsed } = readAll(
      'When you control no Islands, sacrifice ~.',
      'creature',
    );
    expect(unparsed).toEqual([]);
    const a = abilities[0];
    expect(a?.kind).toBe('triggered');
    expect(JSON.stringify(a)).toContain('"kind":"state"');
  });

  test('the card is valid', () => {
    expect(validateCard(SHIP)).toEqual([]);
  });

  test.each(['When you control no, sacrifice ~.', 'When you control a Island, sacrifice ~.'])(
    '%s stays unread',
    (text) => {
      dropped(text, 'creature');
    },
  );
});
