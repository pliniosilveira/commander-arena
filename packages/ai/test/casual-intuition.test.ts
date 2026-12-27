// The casual agent asked to pick among the cards another player's search found (Gifts Ungiven, Intuition): the best are kept from a hand, the worst are given to it.
import type { ChooseCardsDecision, GameView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { chooseCardsFromZone } from '../src/casual-search';

const card = (id: string, manaCost: readonly string[]) => ({ id, types: ['creature'], manaCost });
const view = {
  viewer: 1,
  battlefield: [],
  pendingCards: [card('o1', ['R']), card('o2', ['4', 'R']), card('o3', ['1', 'R'])],
} as unknown as GameView;
const pick = (searchPickToHand: boolean) =>
  ({
    kind: 'chooseCards',
    purpose: 'search',
    legal: ['o1', 'o2', 'o3'],
    min: 1,
    max: 1,
    searchPick: true,
    ...(searchPickToHand ? { searchPickToHand: true } : {}),
  }) as unknown as ChooseCardsDecision;

describe('a pick among the cards another player found', () => {
  test('keeps the best from them when the picked cards leave', () => {
    expect(chooseCardsFromZone(view, pick(false))).toEqual({
      kind: 'chooseCards',
      objects: ['o2'],
    });
  });

  test('gives the worst when the picked card goes to their hand', () => {
    expect(chooseCardsFromZone(view, pick(true))).toEqual({
      kind: 'chooseCards',
      objects: ['o1'],
    });
  });
});
