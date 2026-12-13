// CasualAgent and "you may remove any number of +1/+1 counters ... This spell costs {2} less to cast for each counter removed this way" (CR 118.8, 601.2f), on a real engine state built with
// the scenario DSL: it removes the fewest counters that let it cast the spell, keeps the rest, and the answer is one the engine lists as legal. The card is SYNTHETIC.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer, expectLegal } from './casual-helpers';

const TITAN = 'SYNTHETIC Counter Titan';

const titan: CardDefinition = {
  oracleId: null,
  name: TITAN,
  layout: 'normal',
  support: 'supported',
  colorIdentity: ['G'],
  faces: [
    {
      name: TITAN,
      manaCost: ['6', 'G', 'G'],
      supertypes: [],
      types: ['creature'],
      subtypes: [],
      colors: ['G'],
      power: 5,
      toughness: 5,
      loyalty: null,
      defense: null,
      oracleText:
        'As an additional cost to cast this spell, you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way.',
      spell: null,
      abilities: [],
      additionalCosts: [
        {
          kind: 'removeCountersReduction',
          counter: '+1/+1',
          among: { types: ['creature'], controller: 'you' },
          reduction: 2,
        },
      ],
    },
  ],
} as CardDefinition;

describe('the counters removed to lower a spell’s cost', () => {
  test('removes the fewest that make the spell castable, and the answer is legal', async () => {
    const g = scenario()
      .define(titan)
      .seat(0)
      .hand(TITAN)
      .battlefield('Forest', { count: 6 })
      .battlefield('Grizzly Bears', { counters: { '+1/+1': 4 } })
      .seat(1)
      .build();
    g.act(0).cast(TITAN);
    g.expect.pending('chooseX', 0);
    const count = await answer(g);
    // {6}{G}{G} is eight mana: with six lands one counter ({2} off) is the fewest that makes the spell payable.
    expect(count).toEqual({ kind: 'chooseX', value: 1 });
    expectLegal(g, count);
  });

  test('with the mana to pay the whole cost it removes none', async () => {
    const g = scenario()
      .define(titan)
      .seat(0)
      .hand(TITAN)
      .battlefield('Forest', { count: 8 })
      .battlefield('Grizzly Bears', { counters: { '+1/+1': 4 } })
      .seat(1)
      .build();
    g.act(0).cast(TITAN);
    const count = await answer(g);
    expect(count).toEqual({ kind: 'chooseX', value: 0 });
    expectLegal(g, count);
  });
});
