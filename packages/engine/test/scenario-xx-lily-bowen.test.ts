// "At the beginning of your upkeep, double the number of +1/+1 counters on ~ if its power is 16 or less. Otherwise, remove all but one +1/+1 counter from it, then you gain 1 life for
// each +1/+1 counter removed this way." (Lily Bowen, Raging Grandma): a `conditional` on `thisMatches` over a `doubleCounters`, with a `removeAllCounters` that leaves one (`keep`).
// Pins: CR 701.10 (Double: put as many more counters as it has, so a replacement effect of the counters applies, the ruling of 2024-03-08), CR 614.1a (Branching Evolution), CR 608.2c
// (the test is read as the instruction comes up), CR 122.1 (the counters removed this way), CR 613.4 (power after the layers). Four seats; the cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const LILY = 'SYNTHETIC Raging Grandma';
const DOUBLER = 'SYNTHETIC Branching Growth';

const upkeep: Ability = {
  kind: 'triggered',
  trigger: { kind: 'upkeep', whose: 'you' },
  effect: {
    kind: 'conditional',
    condition: { kind: 'thisMatches', filter: { power: { cmp: 'atMost', value: 16 } } },
    effect: { kind: 'doubleCounters', objects: { kind: 'this' }, counter: '+1/+1' },
    else: {
      kind: 'sequence',
      effects: [
        { kind: 'removeAllCounters', objects: { kind: 'this' }, counter: '+1/+1', keep: 1 },
        {
          kind: 'gainLife',
          player: { kind: 'you' },
          amount: { kind: 'thisWay', what: 'countersRemoved' },
        },
      ],
    },
  },
};

const lily = singleFace({
  name: LILY,
  manaCost: ['3', 'G'],
  types: ['creature'],
  supertypes: ['legendary'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 0,
  toughness: 0,
  oracleText: 'test',
  abilities: [
    {
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: 2 },
    },
    upkeep,
  ],
});

const doubler = singleFace({
  name: DOUBLER,
  manaCost: ['2', 'G'],
  types: ['enchantment'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'test',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'countersDouble',
        what: { types: ['creature'], controller: 'you' },
        counter: '+1/+1',
      },
    },
  ],
});

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** Four seats; seat 0's upkeep is next, with Lily Bowen carrying `counters` +1/+1 counters and `extra` permanents. */
const table = (counters: number, extra: readonly string[] = [], life = 20) => {
  const g = scenario({ seats: 4 })
    .define(lily)
    .define(doubler)
    .seat(0)
    .life(life)
    .library(...LIBRARY)
    .battlefield(...extra)
    .battlefield(LILY, { counters: { '+1/+1': counters } })
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  for (let i = 0; i < 4; i++) g.advanceTo('upkeep', { turn: 'next' });
  g.passAll();
  return g;
};

const counters = (g: ReturnType<typeof table>) => g.object(LILY).counters['+1/+1'] ?? 0;

describe('the card is valid', () => {
  test(LILY, () => {
    expect(validateCard(lily)).toEqual([]);
  });

  test('"keep" is a whole number of 1 or more', () => {
    const bad = {
      ...lily,
      faces: [
        {
          ...lily.faces[0],
          abilities: [
            {
              kind: 'triggered',
              trigger: { kind: 'upkeep', whose: 'you' },
              effect: { kind: 'removeAllCounters', objects: { kind: 'this' }, keep: 0 },
            },
          ],
        },
      ],
    };
    expect(validateCard(bad as never)).not.toEqual([]);
  });
});

describe('power 16 or less: the counters are doubled (CR 701.10)', () => {
  test('two counters become four', () => {
    const g = table(2);
    expect(counters(g)).toBe(4);
    g.expect.life(0, 20);
  });

  test('16 is still 16 or less: sixteen become thirty-two', () => {
    const g = table(16);
    expect(counters(g)).toBe(32);
  });

  test('Branching Evolution applies to the counters put on (the ruling of 2024-03-08): two counters add four', () => {
    const g = table(2, [DOUBLER]);
    expect(counters(g)).toBe(2 + 2 * 2);
  });
});

describe('power more than 16: all but one counter come off and you gain that much life', () => {
  test('seventeen counters: sixteen come off, sixteen life', () => {
    const g = table(17);
    expect(counters(g)).toBe(1);
    g.expect.life(0, 36);
  });

  test('the engine reads the power as it is: counters on a creature that is 0/0 are its power', () => {
    const g = table(40, [], 5);
    expect(counters(g)).toBe(1);
    g.expect.life(0, 44);
  });

  test('only seat 0 gains: the opponents are not changed', () => {
    const g = table(20);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
  });
});
