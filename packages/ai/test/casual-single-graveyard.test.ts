// CasualAgent and "up to two target cards from a single graveyard" (CR 115.1, 404.1; `TargetSpec.singleGraveyard`): the cards it picks all lie in one graveyard, even when the best-scored
// cards are in two. The card is SYNTHETIC, in a state built with the scenario DSL.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer } from './casual-helpers';

const NAME = 'SYNTHETIC Single Yard Exile';

const CARD: CardDefinition = {
  oracleId: null,
  name: NAME,
  layout: 'normal',
  faces: [
    {
      name: NAME,
      manaCost: ['B'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: ['B'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'Exile up to two target cards from a single graveyard.',
      abilities: [],
      spell: {
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'graveyard' } },
            min: 0,
            max: 2,
            singleGraveyard: true,
          },
        ],
        effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } },
      },
    },
  ],
  colorIdentity: ['B'],
  support: 'supported',
};

describe('a single graveyard', () => {
  test('the agent chooses all its cards from one graveyard', async () => {
    const g = scenario()
      .define(CARD)
      .seat(0)
      .hand(NAME)
      .battlefield('Swamp')
      .graveyard('Grizzly Bears')
      .seat(1)
      .graveyard('Grizzly Bears', 'Giant Spider')
      .build();
    g.act(0).cast(NAME);
    const action = await answer(g);
    if (action.kind !== 'chooseTargets')
      throw new Error(`expected chooseTargets, got ${action.kind}`);
    const owners = new Set(
      action.targets.map((t) => {
        if (t.kind !== 'object') throw new Error('expected an object target');
        const o = g.state.objects[t.id];
        return o?.owner;
      }),
    );
    expect(action.targets.length).toBeGreaterThan(0);
    expect(owners.size).toBe(1);
  });
});
