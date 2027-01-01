/** A copy that kept part of itself (`copy-kept.ts`, CR 707.9b): what the board draws of the copied part and of the kept part. */
import { describe, expect, test } from 'vitest';
import { copyKeptOf, costSymbols, thisAbilityText } from '../src/ui/board/copy-kept';

// SYNTHETIC: a card text in the shape of "..., except its name is ~ and it has vigilance and this ability".
const OWN_TEXT =
  'Vigilance\nSYNTHETIC Fury — At the beginning of combat on your turn, you may have this creature become a copy of target creature, except it has vigilance and this ability.';

const base = {
  name: 'SYNTHETIC Guardian',
  manaCost: ['4', 'W', 'W'],
  copiedName: 'SYNTHETIC Titan',
  copyKept: {
    card: 'SYNTHETIC Guardian',
    cardText: OWN_TEXT,
    name: true as const,
    keywords: ['vigilance'],
    thisAbility: true as const,
  },
};

describe('a copy that kept part of itself', () => {
  test('the copied card, its own card, and the kept abilities with the ability word as the chip', () => {
    expect(copyKeptOf(base)).toEqual({
      copiedCard: 'SYNTHETIC Titan',
      ownCard: 'SYNTHETIC Guardian',
      name: true,
      parts: [
        { key: 'keyword:vigilance', short: 'Vigilance', full: 'Vigilance' },
        { key: 'this-ability', short: 'SYNTHETIC Fury', full: OWN_TEXT.split('\n')[1] },
      ],
    });
  });

  test('a copied token has no card to draw, and a double-faced card is asked for by its front face', () => {
    expect(copyKeptOf({ ...base, copiedToken: true })?.copiedCard).toBeNull();
    expect(copyKeptOf({ ...base, copiedName: 'Front // Back' })?.copiedCard).toBe('Front');
  });

  test('nothing for a copy that kept nothing, and nothing for a face-down permanent', () => {
    const { copyKept: _kept, ...plain } = base;
    expect(copyKeptOf(plain)).toBeNull();
    expect(copyKeptOf({ ...base, faceDown: true })).toBeNull();
  });

  test('the text of "this ability" is told only when one paragraph of the card says it', () => {
    expect(thisAbilityText('Flying\nA. It has this ability.\nB. It has this ability.')).toBeNull();
    expect(thisAbilityText('Flying')).toBeNull();
    const unknown = copyKeptOf({ ...base, copyKept: { ...base.copyKept, cardText: 'Flying' } });
    expect(unknown?.parts.at(-1)).toEqual({
      key: 'this-ability',
      short: 'This ability',
      full: 'The ability that made it a copy',
    });
  });

  test('the kept name leaves room for each symbol of the copied cost', () => {
    expect(costSymbols(base)).toBe(3);
    expect(costSymbols({ manaCost: null })).toBe(0);
  });
});
