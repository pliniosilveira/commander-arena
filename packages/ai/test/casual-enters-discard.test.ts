// CasualAgent and "you may discard a land card instead" (Mox Diamond shape, CR 614.12): it discards a land only when it holds a second one. Card: SYNTHETIC.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer } from './casual-helpers';

const MOX = 'SYNTHETIC Discard Rock';
const mox: CardDefinition = {
  oracleId: null,
  name: MOX,
  layout: 'normal',
  faces: [
    {
      name: MOX,
      manaCost: ['0'],
      supertypes: [],
      types: ['artifact'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities: [
        {
          kind: 'replacement',
          replacement: { kind: 'asEntersDiscard', filter: { types: ['land'] } },
        },
      ],
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

function asked(lands: number) {
  const g = scenario({ seats: 2 })
    .define(mox)
    .seat(0)
    .hand(MOX, ...Array.from({ length: lands }, () => 'Forest'))
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(MOX, { pay: true });
  g.passAll();
  return g;
}

describe('the discard for an entering permanent', () => {
  test('with two lands it discards one', async () => {
    const a = await answer(asked(2));
    expect(a).toMatchObject({ kind: 'chooseCards' });
    expect(a.kind === 'chooseCards' ? a.objects : []).toHaveLength(1);
  });

  test('with one land it keeps it', async () => {
    expect(await answer(asked(1))).toEqual({ kind: 'chooseCards', objects: [] });
  });
});
