import type { ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { CARD_ASPECT, cardHeight, showsCardImage } from '../src/ui/board/card-image';

function obj(over: Partial<ObjectView> = {}): ObjectView {
  return {
    id: 'o1',
    owner: 0,
    controller: 0,
    zone: 'battlefield',
    name: 'Bears',
    manaCost: ['1', 'G'],
    supertypes: [],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    power: 2,
    toughness: 2,
    oracleText: '',
    tapped: false,
    damage: 0,
    counters: {},
    isCommander: false,
    summoningSick: false,
    isToken: false,
    keywords: [],
    protector: null,
    support: 'supported',
    targets: [],
    ...over,
  };
}

describe('the whole printed card on a tile', () => {
  test('a tile has the shape of a card, 488 by 680, at any width', () => {
    expect(CARD_ASPECT).toBeCloseTo(488 / 680, 6);
    expect(cardHeight(488)).toBe(680);
    expect(cardHeight(187)).toBe(261);
    expect(cardHeight(100)).toBe(139);
  });

  test.each([
    ['a creature', {}],
    ['a land', { types: ['land'], subtypes: [] }],
    ['a back face', { layout: 'transform', face: 1 }],
    ['a planeswalker', { types: ['planeswalker'], subtypes: ['Ral'] }],
    ['a split card', { layout: 'split' }],
    ['a Saga', { layout: 'saga', types: ['enchantment'], subtypes: ['Saga'] }],
    ['a Class', { layout: 'class', types: ['enchantment'], subtypes: ['Class'] }],
    ['a battle', { types: ['battle'], subtypes: ['Siege'] }],
    ['a melded permanent', { meld: { components: [], manaValue: 13 } }],
    ['a token', { isToken: true }],
  ] as [string, Partial<ObjectView>][])('%s is drawn as its printed card', (_, over) => {
    expect(showsCardImage(obj(over))).toBe(true);
  });

  test('a face-down permanent keeps its drawn back', () => {
    expect(showsCardImage(obj({ faceDown: true, faceDownBy: 'manifest' }))).toBe(false);
  });
});
