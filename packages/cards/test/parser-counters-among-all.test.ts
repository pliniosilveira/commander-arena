// "~ costs {1} less to cast for each counter among players and permanents." (Lumbering Megasloth; the wording is real, its name replaced by ~): the engine's `costReduction` of the spell
// itself, counted by a `sum` of the counters on the battlefield permanents and `countersOnPlayers`. The engine runs it in packages/engine/test/scenario-xx-counters-among-all.test.ts.
import { syntheticCard, validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT = '~ costs {1} less to cast for each counter among players and permanents.';

describe('Lumbering Megasloth: the cost reduction', () => {
  test('lowers to a reduction by every counter on permanents and players', () => {
    const { abilities } = readAll(TEXT, 'creature');
    expect(abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          spells: { kind: 'this' },
          amount: {
            kind: 'sum',
            of: [
              { kind: 'aggregate', how: 'total', stat: 'counters', filter: {} },
              { kind: 'countersOnPlayers' },
            ],
          },
        },
      },
    ]);
    const card = syntheticCard('SYNTHETIC Growth Scales');
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    expect(validateCard({ ...card, faces: [{ ...face, abilities }] } as never)).toEqual([]);
  });

  test.each([
    '~ costs {1} less to cast for each counter among players.',
    '~ costs {1} less to cast for each counter among permanents and players.',
    '~ costs {1} less to cast for each +1/+1 counter among players and permanents.',
    '~ costs {2} less to cast for each counter among players and permanents.',
    '~ costs {1} less to cast for each counter among players and permanents you control.',
  ])('%s is not read', (text) => {
    expect(dropped(text, 'creature').ability).toBeDefined();
  });
});
