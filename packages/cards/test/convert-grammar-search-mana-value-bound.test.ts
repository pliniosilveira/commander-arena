// "Search your library for a creature card with mana value 2 or less, reveal it, put it into your hand, then shuffle." and "... with mana value 6 or greater ..." (Trinket Mage, Ranger-Captain
// of Eos, Fierce Empath; CR 701.23a, 202.3): the search finds only a card whose mana value is within the bound. SYNTHETIC cards; the Oracle lines are the real example lines of the family of
// reports/families.json (the owner's run). Played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const TAIL = ', reveal it, put it into your hand, then shuffle.';
const less = parsed(
  'SYNTHETIC Small Seeker',
  'Sorcery',
  `Search your library for a creature card with mana value 2 or less${TAIL}`,
  { manaCost: '{G}' },
);
const greater = parsed(
  'SYNTHETIC Big Seeker',
  'Sorcery',
  `Search your library for a creature card with mana value 5 or greater${TAIL}`,
  { manaCost: '{G}' },
);

const table = (card: typeof less) =>
  scenario()
    .define(card)
    .seat(0)
    .hand(card.name)
    .pool('G')
    .library('Serra Angel', 'Llanowar Elves', 'Grizzly Bears', 'Forest')
    .seat(1)
    .library('Island', 'Island')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('a search limited by mana value (CR 701.23a, 202.3)', () => {
  test('the cards are valid', () => {
    expect(validateCard(less)).toEqual([]);
    expect(validateCard(greater)).toEqual([]);
  });

  test('"2 or less": the cheap creature can be found, the dear one cannot', () => {
    const g = table(less);
    g.act(0).cast(less.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('"2 or less": a card above the limit is not a legal choice', () => {
    const g = table(less);
    g.act(0).cast(less.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards('Serra Angel')).toThrow();
  });

  test('"5 or greater": only the dear creature can be found', () => {
    const g = table(greater);
    g.act(0).cast(greater.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards('Grizzly Bears')).toThrow();
    g.act(0).chooseCards('Serra Angel');
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
  });

  test('other limits are not read', () => {
    for (const bound of ['less than 3', '2 or fewer', '2 or less or 4 or greater']) {
      expect(
        dropped(
          `Search your library for a creature card with mana value ${bound}${TAIL}`,
          'sorcery',
        ),
        bound,
      ).toBeTruthy();
    }
  });
});
