// `worthCasting` (src/casual-priority.ts) and an edict: "Each opponent sacrifices an artifact or enchantment of their
// choice" does nothing when no opponent has one. Found by the blunder rate in a precon game (Tribute to the Wild):
// the HeuristicAgent cast it in the opponent's end step against lands and creatures only. The card is SYNTHETIC.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { worthCasting } from '../src/casual-priority';

const TOLL: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Wild Toll',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Wild Toll',
      manaCost: ['1', 'G'],
      supertypes: [],
      types: ['instant'],
      subtypes: [],
      colors: ['G'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'Each opponent sacrifices an artifact or enchantment of their choice.',
      abilities: [],
      spell: {
        effect: {
          kind: 'sacrifice',
          objects: {
            kind: 'choose',
            filter: { anyOf: [{ types: ['artifact'] }, { types: ['enchantment'] }] },
          },
          player: { kind: 'eachOpponent' },
        },
      },
    },
  ],
  colorIdentity: ['G'],
  support: 'supported',
};

function worth(theirs: string[]): boolean {
  const view = scenario()
    .define(TOLL)
    .seat(0)
    .battlefield('Forest', 'Forest', 'Sol Ring')
    .hand(TOLL.name)
    .seat(1)
    .battlefield(...theirs)
    .build()
    .view(0);
  const spell = view.seats[0]?.hand?.[0];
  if (spell === undefined) throw new Error('no card in hand');
  return worthCasting(view, spell);
}

test('it is not worth casting against lands and creatures only, even with an artifact of its own', () => {
  expect(worth(['Plains', 'Grizzly Bears'])).toBe(false);
});

test('it is worth casting when an opponent has an artifact', () => {
  expect(worth(['Plains', 'Sol Ring'])).toBe(true);
});
