import type { StoredCard } from '@commander-arena/cards';
import { describe, expect, test } from 'vitest';
import type { ImportedEntry } from '../src/import/types';
import { deckCardPicture, groupEntries, typeGroupOf } from '../src/ui/import/deck-view-model';

/** SYNTHETIC cards: only the fields the grouping reads. */
function card(name: string, typeLine: string, cmc = 0): StoredCard {
  return { name, cmc, faces: [{ name, typeLine, imageUris: null }] } as unknown as StoredCard;
}
function entry(c: StoredCard, section: 'commander' | 'main' = 'main', count = 1): ImportedEntry {
  return { card: { stored: c }, count, section } as unknown as ImportedEntry;
}

describe('deck screen grouping', () => {
  test('a land creature is a land; an artifact creature is a creature', () => {
    expect(typeGroupOf(card('A', 'Land Creature — Dryad'))).toBe('Land');
    expect(typeGroupOf(card('B', 'Artifact Creature — Golem'))).toBe('Creature');
    expect(typeGroupOf(card('C', 'Legendary Enchantment — Saga'))).toBe('Enchantment');
  });

  test('groups in a fixed order, commander first, sorted alphabetically', () => {
    const groups = groupEntries([
      entry(card('Forest', 'Basic Land — Forest'), 'main', 5),
      entry(card('Big', 'Creature — Giant', 5)),
      entry(card('Small', 'Creature — Elf', 1)),
      entry(card('Boss', 'Legendary Creature — Elf', 3), 'commander'),
    ]);
    expect(groups.map((g) => g.group)).toEqual(['Commander', 'Creature', 'Land']);
    expect(groups[1]?.entries.map((e) => e.card.stored.name)).toEqual(['Big', 'Small']);
    expect(groups[2]?.count).toBe(5);
  });
});

describe('deckCardPicture: one picture per card, never a default first and the listed printing after', () => {
  // SYNTHETIC: picture links of a made-up card.
  const def = 'https://cards.scryfall.io/normal/front/a/a/default.jpg';
  const kept = 'https://cards.scryfall.io/normal/front/b/b/listed.jpg';
  const commander = {
    name: 'Some Commander',
    cmc: 0,
    faces: [{ name: 'Some Commander', typeLine: 'Legendary Creature', imageUris: { normal: def } }],
  } as unknown as StoredCard;
  const stored = { name: 'Some Commander', normal: kept, artCrop: null };

  test('the links stored with the deck draw the listed printing at once, even while a lookup is out', () => {
    expect(deckCardPicture({ card: commander, listed: true, kept: stored, pending: true })).toBe(
      kept,
    );
  });

  test('while the listed printing is looked up, the cell waits instead of drawing the default', () => {
    expect(deckCardPicture({ card: commander, listed: true, pending: true })).toBeUndefined();
    const found = { name: 'Some Commander', normal: kept };
    expect(deckCardPicture({ card: commander, listed: true, found, pending: false })).toBe(kept);
  });

  test('the default is drawn only when the list names no printing, or Scryfall cannot give it', () => {
    expect(deckCardPicture({ card: commander, listed: false, pending: true })).toBe(def);
    expect(deckCardPicture({ card: commander, listed: true, pending: false })).toBe(def);
  });

  test('a printing picked in this visit wins; a printing of another card is never drawn', () => {
    const chosen = 'https://cards.scryfall.io/normal/front/c/c/picked.jpg';
    expect(
      deckCardPicture({ card: commander, chosen, listed: true, kept: stored, pending: false }),
    ).toBe(chosen);
    const other = { name: 'Another Card', normal: kept, artCrop: null };
    expect(deckCardPicture({ card: commander, listed: true, kept: other, pending: false })).toBe(
      def,
    );
  });
});
