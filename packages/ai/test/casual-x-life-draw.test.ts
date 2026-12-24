// "You draw X cards and you lose X life." (Skeletal Scrying, CR 119.3): the CasualAgent announces no X that would leave it in danger. The card is SYNTHETIC (scenario define).
import type { CardDefinition } from '@commander-arena/engine';
import { SYNTHETIC_CARDS } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const NAME = 'SYNTHETIC Grave Lore';
const base = SYNTHETIC_CARDS['SYNTHETIC Kicker Sacrifice Draw'] as CardDefinition;
const LORE: CardDefinition = {
  ...base,
  oracleId: 'synthetic-grave-lore',
  name: NAME,
  faces: [
    {
      ...(base.faces[0] as CardDefinition['faces'][number]),
      name: NAME,
      manaCost: ['X', 'B'],
      types: ['instant'],
      oracleText:
        'As an additional cost to cast this spell, exile X cards from your graveyard.\nYou draw X cards and you lose X life.',
      abilities: [],
      additionalCosts: [{ kind: 'exileFromGraveyard', filter: {}, count: 1, countX: true }],
      spell: {
        x: true,
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } },
            { kind: 'loseLife', player: { kind: 'you' }, amount: { kind: 'x' } },
          ],
        },
      },
    },
  ],
};

async function announced(life: number): Promise<unknown> {
  const many = Array.from({ length: 10 }, () => 'Swamp');
  const g = scenario()
    .define(LORE)
    .seat(0)
    .life(life)
    .hand(NAME)
    .battlefield(...many)
    .graveyard(...many)
    .library(...many)
    .seat(1)
    .library(...many)
    .build();
  g.act(0).cast(NAME);
  const view = g.view(0);
  if (view.pending?.kind !== 'chooseX') throw new Error('X is not asked');
  return new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
}

describe('CasualAgent and an X that costs life', () => {
  test('it keeps a life margin', async () => {
    const answer = (await announced(8)) as { value: number };
    expect(answer.value).toBeGreaterThanOrEqual(0);
    expect(answer.value).toBeLessThan(8);
  });

  test('with plenty of life it takes all the mana and graveyard allow', async () => {
    expect(await announced(40)).toEqual({ kind: 'chooseX', value: 9 });
  });
});
