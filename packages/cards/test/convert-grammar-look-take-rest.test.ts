// "Look at the top N cards of your library. Put K of them|those cards into your hand and the rest|the other into your graveyard | on the bottom of your library [in any order]" (Commune with
// Evil, Rakshasa's Bargain, Dark Bargain, Accumulate Wisdom, See the Truth, Stress Dream, A Little Chat and the other cards of the family; CR 401.2, 401.4, 404.1, 701.20a): the engine's
// `lookAtTop` with `take.max` and `take.min` of K and the rest where the text says. SYNTHETIC cards carrying the real Oracle lines; played through applyAction.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const spell = (name: string, text: string): CardDefinition =>
  parsed(`SYNTHETIC ${name}`, 'Sorcery', text, { manaCost: '{1}' });

const GRAVE_TWO = spell(
  'Dig Two',
  'Look at the top four cards of your library. Put two of them into your hand and the rest into your graveyard.',
);
const GRAVE_OTHER = spell(
  'Dig Other',
  'Look at the top three cards of your library. Put two of those cards into your hand and the other into your graveyard.',
);
const BOTTOM_THOSE = spell(
  'Dig Bottom',
  'Look at the top three cards of your library. Put one of those cards into your hand and the rest on the bottom of your library in any order.',
);
const BOTTOM_OTHER = spell(
  'Dig Other Bottom',
  'Look at the top three cards of your library. Put two of those cards into your hand and the other on the bottom of your library.',
);

const LIB = ['Forest', 'Island', 'Swamp', 'Mountain'] as const;

function table(card: CardDefinition) {
  let b = scenario().define(card).seat(0).hand(card.name).pool('C');
  LIB.forEach((name, i) => {
    b = b.library(name, { label: String.fromCharCode(97 + i) });
  });
  b = b.library('Plains', 'Plains', 'Plains');
  return b.seat(1).library('Plains', 'Plains').at('precombatMain', { active: 0, turn: 3 }).build();
}

/** The names of the cards in a zone of seat 0, the spell itself left out (it is in the graveyard once it has resolved). */
function names(g: ReturnType<typeof table>, zone: 'hand' | 'graveyard'): string[] {
  const ids = g.state.seats[0]?.[zone] ?? [];
  return ids
    .map((id) => {
      const obj = g.state.objects[id as keyof typeof g.state.objects];
      const card = obj?.card == null ? undefined : g.state.cards[obj.card];
      return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
    })
    .filter((n) => !n.startsWith('SYNTHETIC'))
    .sort();
}

describe('the cards are valid', () => {
  test.each([GRAVE_TWO, GRAVE_OTHER, BOTTOM_THOSE, BOTTOM_OTHER])('$name', (c) => {
    expect(validateCard(c)).toEqual([]);
  });
});

describe('look at the top N, take K, the rest goes where the text says (CR 401.2, 404.1)', () => {
  test('two of four into the hand, the other two into the graveyard', () => {
    const g = table(GRAVE_TWO);
    g.act(0).cast(GRAVE_TWO.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('b', 'c');
    expect(names(g, 'hand')).toEqual(['Island', 'Swamp']);
    expect(names(g, 'graveyard')).toEqual(['Forest', 'Mountain']);
    g.expect.invariants();
  });

  test('"the other" is the one card left: two of three into the hand, one into the graveyard', () => {
    const g = table(GRAVE_OTHER);
    g.act(0).cast(GRAVE_OTHER.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('a', 'c');
    expect(names(g, 'hand')).toEqual(['Forest', 'Swamp']);
    expect(names(g, 'graveyard')).toEqual(['Island']);
  });

  test('"those cards" and the bottom in any order: one into the hand, two stay in the library', () => {
    const g = table(BOTTOM_THOSE);
    g.act(0).cast(BOTTOM_THOSE.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('c');
    expect(names(g, 'hand')).toEqual(['Swamp']);
    expect(names(g, 'graveyard')).toEqual([]);
  });

  test('two of three into the hand, the other on the bottom of the library', () => {
    const g = table(BOTTOM_OTHER);
    g.act(0).cast(BOTTOM_OTHER.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('a', 'b');
    expect(names(g, 'hand')).toEqual(['Forest', 'Island']);
    expect(names(g, 'graveyard')).toEqual([]);
  });
});

describe('the wordings that stay unread', () => {
  test.each([
    // nothing would be left, or more than the cards looked at
    'Look at the top three cards of your library. Put three of them into your hand and the rest into your graveyard.',
    'Look at the top two cards of your library. Put three of them into your hand and the rest into your graveyard.',
    // "the other" says one card is left
    'Look at the top four cards of your library. Put one of them into your hand and the other into your graveyard.',
    'Look at the top four cards of your library. Put one of those cards into your hand and the other on the bottom of your library.',
    // another place for the rest, another library
    'Look at the top four cards of your library. Put two of them into your hand and the rest into exile.',
    "Look at the top four cards of target player's library. Put two of them into your hand and the rest into your graveyard.",
  ])('SYNTHETIC near miss: %s', (text) => {
    expect(dropped(text, 'sorcery'), text).toBeTruthy();
  });
});
