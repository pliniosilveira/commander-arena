// "Return all creatures to their owners' hands except for Krakens, Leviathans, Octopuses, and Serpents." (CR 205.3m): the mass bounce selector excludes creature types.
// SYNTHETIC wording of the real line; the lowering is the engine's `notSubtypes` on an `each` selector.
import { validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const LINE =
  "Return all creatures to their owners' hands except for Krakens, Leviathans, Octopuses, and Serpents.";

describe('the grammar reads the exception', () => {
  test('the spell moves every creature without a listed type to its owner hand', () => {
    const { spell, unparsed } = readAll(LINE, 'instant');
    expect(unparsed).toEqual([]);
    const text = JSON.stringify(spell);
    expect(text).toContain('"notSubtypes":["Kraken","Leviathan","Octopus","Serpent"]');
  });

  test('the card is valid', () => {
    const card = parsed('SYNTHETIC Selective Tide', 'Instant', LINE, {
      manaCost: '{3}{U}{U}',
      colors: ['U'],
    });
    expect(validateCard(card)).toEqual([]);
  });

  test.each([
    "Return all creatures to their owners' hands except for Kraken.",
    "Return target creature to its owner's hand except for Krakens.",
  ])('%s stays unread', (text) => {
    dropped(text, 'instant');
  });
});
