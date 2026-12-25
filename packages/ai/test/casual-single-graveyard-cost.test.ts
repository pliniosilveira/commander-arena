// CasualAgent and the cost "Exile two creature cards from a single graveyard" (CR 118.3, 404.1; `Cost` `exileFromGraveyard.singleGraveyard`): the cards it pays with all lie in one
// graveyard, an opponent's before its own. The card is SYNTHETIC, in a state built with the scenario DSL.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer } from './casual-helpers';

const NAME = 'SYNTHETIC Soil';

const CARD: CardDefinition = {
  oracleId: null,
  name: NAME,
  layout: 'normal',
  faces: [
    {
      name: NAME,
      manaCost: ['G'],
      supertypes: [],
      types: ['enchantment'],
      subtypes: [],
      colors: ['G'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: '{1}, Exile two creature cards from a single graveyard: You gain 1 life.',
      spell: null,
      abilities: [
        {
          kind: 'activated',
          cost: [
            { kind: 'mana', symbols: ['1'] },
            {
              kind: 'exileFromGraveyard',
              filter: { types: ['creature'] },
              count: 2,
              singleGraveyard: true,
            },
          ],
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        },
      ],
    },
  ],
  colorIdentity: ['G'],
  support: 'supported',
};

describe('a single graveyard', () => {
  test('the agent pays with two cards of one graveyard, an opponent’s', async () => {
    const g = scenario({ seats: 3 })
      .define(CARD)
      .seat(0)
      .battlefield(NAME, 'Forest')
      .graveyard('Grizzly Bears', 'Giant Spider')
      .seat(1)
      .graveyard('Grizzly Bears')
      .seat(2)
      .graveyard('Grizzly Bears', 'Giant Spider')
      .build();
    g.act(0).activate(NAME, { pay: true });
    const action = await answer(g);
    if (action.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${action.kind}`);
    const owners = action.objects.map((id) => g.state.objects[id]?.owner);
    expect(owners).toEqual([2, 2]);
    g.act(0).choose(action);
    g.passAll();
    expect(g.state.seats[2]?.graveyard).toHaveLength(0);
  });
});
