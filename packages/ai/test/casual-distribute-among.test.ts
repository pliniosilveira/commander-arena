// CasualAgent and an effect that distributes counters among untargeted creatures (CR 608.2d, `purpose` 'distributeCounters'): "distribute three +1/+1 counters among any number of
// creatures you control", asked one counter at a time. The card is SYNTHETIC: the engine's divided-damage enterer with the division changed to the untargeted one.
import { type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer } from './casual-helpers';

const base = syntheticCard('SYNTHETIC Divided Enterer');
const face = base.faces[0];
const ability = face?.abilities[0];
if (face === undefined || ability?.kind !== 'triggered') throw new Error('no trigger');
const GIVER: CardDefinition = {
  ...base,
  name: 'SYNTHETIC Counter Spreader',
  faces: [
    {
      ...face,
      name: 'SYNTHETIC Counter Spreader',
      abilities: [
        {
          ...ability,
          targets: [],
          effect: {
            kind: 'distributeCountersAmong',
            counter: '+1/+1',
            count: 3,
            among: {
              kind: 'each',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
            },
          },
        },
      ],
    },
  ],
} as CardDefinition;
const V22 = 'SYNTHETIC Vanilla 2/2';
const V55 = 'SYNTHETIC Vanilla 5/5';

describe('the agent gives every counter of an untargeted division to its strongest creature', () => {
  const game = (seats: 2 | 3 | 4) => {
    const b = scenario({ seats })
      .define(GIVER)
      .seat(0)
      .hand(GIVER.name)
      .battlefield('Mountain', { count: 6 })
      .battlefield(V22, { label: 'weak' })
      .battlefield(V55, { label: 'strong' });
    b.seat(1).battlefield(V55, { label: 'theirs' });
    if (seats >= 3) b.seat(2).battlefield(V55, { label: 'third' });
    if (seats === 4) b.seat(3).battlefield(V55, { label: 'fourth' });
    return b.build();
  };

  test.each([2, 3, 4] as const)(
    '%i seats: all three on its own strongest creature (the 6/6 itself, not the 5/5), never on an opponent',
    async (seats) => {
      const g = game(seats);
      g.act(0).cast(GIVER.name, { pay: true });
      g.passAll();
      for (let i = 0; i < 3; i += 1) {
        const action = await answer(g);
        expect(action).toEqual({ kind: 'choosePermanents', objects: [g.id(GIVER.name)] });
        g.act(0).choose(action);
      }
      g.expect.counters(GIVER.name, { '+1/+1': 3 });
      g.expect.counters('strong', {});
      g.expect.counters('weak', {});
      g.expect.counters('theirs', {});
      g.expect.pending('priority', 0);
    },
  );
});
