// The order of a set of spells (src/heuristic-sets.ts `order`): a mana rock is cast first, so its mana goes to the rest of the
// set. In the AI pilot games Shivan Devastator ({X}{R}) went first, its X took both lands, and Sol Ring stayed in hand. A
// creature that makes mana is summoning sick and a rock that enters tapped makes none this turn: neither goes first for it.
// Real cards (Sol Ring, Serra Angel, Llanowar Elves) and a SYNTHETIC X creature of the engine's fixtures, in a scenario hand.
import type { ObjectView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { isManaRock, order } from '../src/heuristic-sets';
import { DEFAULT_WEIGHTS } from '../src/index';

function handOf(...cards: string[]) {
  const g = scenario()
    .seat(0)
    .hand(...cards)
    .battlefield('Forest', 'Forest')
    .seat(1)
    .build();
  const view = g.view(0);
  const hand = view.seats[0]?.hand ?? [];
  const card = (name: string): ObjectView => {
    const o = hand.find((h) => h.name === name);
    if (o === undefined) throw new Error(`${name} not in hand`);
    return o;
  };
  return { view, card };
}

describe('mana rocks in the order of a set', () => {
  test('Sol Ring goes before a creature worth more, and before an X spell', () => {
    const { view, card } = handOf('Serra Angel', 'SYNTHETIC Hydra Cub', 'Sol Ring');
    const set = ['Serra Angel', 'SYNTHETIC Hydra Cub', 'Sol Ring'].map((n) => ({
      obj: card(n),
      face: undefined,
    }));
    expect(order(view, set, DEFAULT_WEIGHTS)[0]?.obj.name).toBe('Sol Ring');
  });

  test('a rock is a noncreature permanent that taps for mana; a mana creature is not', () => {
    const { card } = handOf('Sol Ring', 'Llanowar Elves', 'Serra Angel');
    expect(isManaRock(card('Sol Ring'))).toBe(true);
    expect(isManaRock(card('Llanowar Elves'))).toBe(false);
    expect(isManaRock(card('Serra Angel'))).toBe(false);
  });
});
