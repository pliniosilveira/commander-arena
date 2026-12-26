// CasualAgent and a division of damage PREVENTED (`preventDividedDamage`, Angel of Salvation; CR 601.2d, 615.7): all of it on itself, never on an opponent. The card is SYNTHETIC: the
// engine's divided-damage enterer with the effect changed to a prevention of 5.
import { applyAction, type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { answer } from './casual-helpers';

const base = syntheticCard('SYNTHETIC Divided Enterer');
const face = base.faces[0];
const ability = face?.abilities[0];
if (face === undefined || ability?.kind !== 'triggered') throw new Error('no trigger');
const GUARD: CardDefinition = {
  ...base,
  name: 'SYNTHETIC Guard Angel',
  faces: [
    {
      ...face,
      name: 'SYNTHETIC Guard Angel',
      abilities: [
        {
          ...ability,
          targets: [
            {
              id: 't1',
              what: { kind: 'anyTarget' },

              divide: { total: 5, prevents: true },
            },
          ],
          effect: { kind: 'preventDividedDamage', to: { kind: 'target', id: 't1' } },
        },
      ],
    },
  ],
} as CardDefinition;

test('the agent keeps the whole prevention for itself', async () => {
  const g = scenario({ seats: 3 })
    .define(GUARD)
    .seat(0)
    .hand(GUARD.name)
    .battlefield('Mountain', { count: 6 })
    .build();
  g.act(0).cast(GUARD.name, { pay: true });
  g.passAll();
  const action = await answer(g);
  expect(action).toMatchObject({
    kind: 'chooseTargets',
    targets: [{ kind: 'player', seat: 0, share: 5 }],
  });
  expect(applyAction(g.state, 0, action).ok).toBe(true);
  g.passAll();
});
