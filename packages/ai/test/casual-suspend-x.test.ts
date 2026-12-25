// CasualAgent and "Suspend X" (CR 107.3d): it takes the special action and announces an X of its own (three at most), on a SYNTHETIC card.
import type { CardDefinition } from '@commander-arena/engine';
import { syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer, expectLegal } from './casual-helpers';

const BASE = syntheticCard('SYNTHETIC Suspend Bear');
const CARD: CardDefinition = {
  ...BASE,
  name: 'SYNTHETIC Suspend X Bear',
  faces: BASE.faces.map((f) => ({
    ...f,
    name: 'SYNTHETIC Suspend X Bear',
    abilities: [
      {
        kind: 'keyword',
        keyword: { kind: 'suspend', count: 'X', cost: [{ kind: 'mana', symbols: ['X', 'G'] }] },
      },
    ],
  })) as CardDefinition['faces'],
};

describe('suspend X', () => {
  test.each([
    [2, 1],
    [7, 3],
  ])('with %i Forests it announces X = %i', async (forests, x) => {
    const g = scenario()
      .define(CARD)
      .seat(0)
      .hand(CARD.name)
      .battlefield('Forest', { count: forests })
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).suspend(CARD.name);
    const chosen = await answer(g);
    expect(chosen).toEqual({ kind: 'chooseX', value: x });
    expectLegal(g, chosen);
  });
});
