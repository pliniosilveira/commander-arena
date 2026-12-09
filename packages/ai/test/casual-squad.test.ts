// CasualAgent and Squad (CR 702.157a), on a real engine state built with the scenario DSL: the question "how many times to pay the squad cost" is answered with as many
// payments as it can afford (every payment is a token copy), and the answer is one the engine lists as legal.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer, expectLegal } from './casual-helpers';

const SQUAD = 'SYNTHETIC Squad Recruit';

const recruit: CardDefinition = {
  oracleId: null,
  name: SQUAD,
  layout: 'normal',
  support: 'supported',
  colorIdentity: ['W'],
  faces: [
    {
      name: SQUAD,
      manaCost: ['1', 'W'],
      supertypes: [],
      types: ['creature'],
      subtypes: ['Human', 'Soldier'],
      colors: ['W'],
      power: 2,
      toughness: 2,
      loyalty: null,
      defense: null,
      oracleText: 'Squad {1}{W}',
      spell: null,
      abilities: [
        {
          kind: 'keyword',
          keyword: { kind: 'squad', cost: [{ kind: 'mana', symbols: ['1', 'W'] }] },
        },
      ],
    },
  ],
} as CardDefinition;

describe('Squad', () => {
  test('pays the squad cost as many times as it can afford, and the answer is legal', async () => {
    const g = scenario()
      .seat(0)
      .define(recruit)
      .hand(SQUAD)
      .battlefield('Plains', { count: 6 })
      .seat(1)
      .build();
    g.act(0).cast(SQUAD);
    g.expect.pending('chooseX', 0);
    const count = await answer(g);
    // 6 lands: {1}{W} to cast and {1}{W} for each of two payments.
    expect(count).toEqual({ kind: 'chooseX', value: 2 });
    expectLegal(g, count);
  });
});
