// "Creatures without flying or islandwalk can't attack." (Stormtide Leviathan; CR 508.1a, 702.14a, 702.14e): a restriction on a group named by what it lacks, read after the layers.
// The wording is the real line; the lowering is `restriction: cantAttack` over `notKeywords` and `notLandwalks`.
import { validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const LINE = "Creatures without flying or islandwalk can't attack.";

describe('the grammar reads the restriction', () => {
  test('the subject lacks flying and islandwalk, and the restriction is cantAttack', () => {
    const { abilities, unparsed } = readAll(LINE, 'enchantment');
    expect(unparsed).toEqual([]);
    const text = JSON.stringify(abilities);
    expect(text).toContain('"notKeywords":["flying"]');
    expect(text).toContain('"notLandwalks":["Island"]');
    expect(text).toContain('"restriction":"cantAttack"');
  });

  test('without the landwalk it reads too', () => {
    const { abilities, unparsed } = readAll(
      "Creatures without flying can't attack.",
      'enchantment',
    );
    expect(unparsed).toEqual([]);
    expect(JSON.stringify(abilities)).not.toContain('notLandwalks');
  });

  test('the card is valid', () => {
    const card = parsed('SYNTHETIC Tide Gate', 'Enchantment', LINE, {
      manaCost: '{3}{U}',
      colors: ['U'],
    });
    expect(validateCard(card)).toEqual([]);
  });

  test.each([
    "Creatures without flying or witchwalk can't attack.",
    "Creatures without flying or islandwalk or reach can't attack.",
    "Creatures without islandwalk can't attack.",
  ])('%s stays unread', (text) => {
    dropped(text, 'enchantment');
  });
});
