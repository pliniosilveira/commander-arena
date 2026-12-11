// "If damage would be dealt to ~ while it has a +1/+1 counter on it, prevent that damage, remove that many +1/+1 counters from it, then give each player a rad counter for each +1/+1
// counter removed this way." (Bloatfly Swarm; the wording is real, its name replaced by ~): the engine's `preventDamageToThis` with `removeCounter`, `removeThatMany` and
// `giveEachPlayerPerRemoved`, working while the permanent has the counter. Every other line is SYNTHETIC: near misses the grammar must not read. The engine runs it in
// packages/engine/test/scenario-xx-bloatfly-swarm.test.ts.
import { syntheticCard, validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  'If damage would be dealt to ~ while it has a +1/+1 counter on it, prevent that damage, remove that many +1/+1 counters from it, then give each player a rad counter for each +1/+1 counter removed this way.';

describe('Bloatfly Swarm: the prevention that takes the counters', () => {
  test('lowers to the prevention, with its condition', () => {
    const { abilities } = readAll(TEXT, 'creature');
    expect(abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'preventDamageToThis',
          subject: { kind: 'this' },
          scope: 'all',
          removeCounter: '+1/+1',
          removeThatMany: true,
          giveEachPlayerPerRemoved: 'rad',
        },
        condition: { kind: 'thisMatches', filter: { hasCounter: '+1/+1' } },
      },
    ]);
    const card = syntheticCard('SYNTHETIC Growth Scales');
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    expect(validateCard({ ...card, faces: [{ ...face, abilities }] } as never)).toEqual([]);
  });

  test.each([
    'If damage would be dealt to ~ while it has a +1/+1 counter on it, prevent that damage, remove that many +1/+1 counters from it, then give each opponent a rad counter for each +1/+1 counter removed this way.',
    'If damage would be dealt to ~ while it has a +1/+1 counter on it, prevent that damage, remove that many -1/-1 counters from it, then give each player a rad counter for each +1/+1 counter removed this way.',
    'If damage would be dealt to ~ while it has a charge counter on it, prevent that damage, remove that many charge counters from it, then give each player a rad counter for each charge counter removed this way.',
    'If damage would be dealt to ~, prevent that damage, remove that many +1/+1 counters from it, then give each player a rad counter for each +1/+1 counter removed this way.',
  ])('%s is not read', (text) => {
    expect(dropped(text, 'creature').ability).toBeDefined();
  });
});
