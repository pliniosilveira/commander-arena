// Upgrades Unleashed (Neon Dynasty Commander), counters group: the lines of Ascendant Acolyte, Ulasht, Kaima and Concord with the Kami read through the whole pipeline (the node each
// lowers to) and the near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-counters-among-kind.test.ts and
// scenario-xx-goaded-count.test.ts, and the real cards are played in scenario-upgrades-counters.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const entersWith = (count: unknown) => [
  { kind: 'replacement', replacement: { kind: 'entersWithCounters', counter: '+1/+1', count } },
];

describe('"for each +1/+1 counter among other creatures you control" (Ascendant Acolyte, CR 122.1, 614.12)', () => {
  test('lowers to an aggregate of the counters of one kind', () => {
    expect(
      readAll(
        'SYNTHETIC Card enters with a +1/+1 counter on it for each +1/+1 counter among other creatures you control.',
        'creature',
      ).abilities,
    ).toEqual(
      entersWith({
        kind: 'aggregate',
        how: 'total',
        stat: 'counters',
        counter: '+1/+1',
        filter: { types: ['creature'], other: true, controller: 'you' },
      }),
    );
  });

  test.each([
    'SYNTHETIC Card enters with a +1/+1 counter on it for each counter among other creatures you control.',
    'SYNTHETIC Card enters with a +1/+1 counter on it for each +1/+1 counter among other creatures.',
    'SYNTHETIC Card enters with two +1/+1 counters on it for each +1/+1 counter among other creatures you control.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').stoppedAt).toBeDefined();
  });
});

describe('two "for each" counts of one kind of counter (Ulasht, the Hate Seed, CR 614.12)', () => {
  test('lowers to the sum of the two counts', () => {
    expect(
      readAll(
        'SYNTHETIC Card enters with a +1/+1 counter on it for each other red creature you control and a +1/+1 counter on it for each other green creature you control.',
        'creature',
      ).abilities,
    ).toEqual(
      entersWith({
        kind: 'sum',
        of: [
          {
            kind: 'countOf',
            filter: { types: ['creature'], colors: ['R'], other: true, controller: 'you' },
          },
          {
            kind: 'countOf',
            filter: { types: ['creature'], colors: ['G'], other: true, controller: 'you' },
          },
        ],
      }),
    );
  });

  test.each([
    'SYNTHETIC Card enters with a +1/+1 counter on it for each other red creature you control and a -1/-1 counter on it for each other green creature you control.',
    'SYNTHETIC Card enters with a +1/+1 counter on it for each other red creature you control and a +1/+1 counter for each other green creature you control.',
  ])('another kind of counter in the second count is dropped (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').stoppedAt).toBeDefined();
  });
});

describe('"goad each creature your opponents control that\'s enchanted by an Aura you control" (Kaima, CR 303.4e, 701.15a)', () => {
  const line =
    "At the beginning of your end step, goad each creature your opponents control that's enchanted by an Aura you control. Put a +1/+1 counter on ~ for each creature goaded this way.";

  test('the real line lowers to a goad and a counter for each creature goaded', () => {
    expect(readAll(line, 'creature').abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'endStep', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'goad',
              objects: {
                kind: 'each',
                filter: { types: ['creature'], controller: 'opponent', enchantedByYou: true },
              },
            },
            {
              kind: 'addCounters',
              objects: { kind: 'this' },
              counter: '+1/+1',
              count: { kind: 'thisWay', what: 'goadedCount' },
            },
          ],
        },
      },
    ]);
  });

  test.each([
    "At the beginning of your end step, goad each creature your opponents control that's enchanted by an Aura your opponents control.",
    'At the beginning of your end step, put a +1/+1 counter on ~ for each creature goaded this way.',
    'At the beginning of your end step, tap each creature your opponents control. Put a +1/+1 counter on ~ for each creature goaded this way.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').stoppedAt).toBeDefined();
  });
});

describe('"you control an enchanted creature" (Concord with the Kami, CR 303.4, 301.5)', () => {
  test('the condition lowers to a creature with an Aura attached', () => {
    expect(
      readAll(
        'At the beginning of your end step, draw a card if you control an enchanted creature.',
        'enchantment',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'endStep', whose: 'you' },
        effect: {
          kind: 'conditional',
          condition: {
            kind: 'controlsAtLeast',
            filter: { types: ['creature'], enchanted: true },
            count: 1,
          },
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
      },
    ]);
  });

  test('the whole modal trigger: choose one or more of three modes, two of them conditional', () => {
    const [ability] = readAll(
      [
        'At the beginning of your end step, choose one or more —',
        '• Put a +1/+1 counter on target creature with a counter on it.',
        '• Draw a card if you control an enchanted creature.',
        '• Create a 1/1 colorless Spirit creature token if you control an equipped creature.',
      ].join('\n'),
      'enchantment',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      chooseModes: { min: 1, max: 3 },
      modes: [
        { targets: [{ what: { filter: { types: ['creature'], hasCounter: true } } }] },
        { effect: { kind: 'conditional', condition: { filter: { enchanted: true } } } },
        { effect: { kind: 'conditional', condition: { filter: { equipped: true } } } },
      ],
    });
  });

  test.each([
    'At the beginning of your end step, draw a card if you control an enchanted creature you control.',
    'At the beginning of your end step, draw a card if enchanted creature is red.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'enchantment').stoppedAt).toBeDefined();
  });

  test('the permanent an Aura is attached to still has no article: "enchanted creature" is the host', () => {
    expect(
      readAll('Whenever enchanted creature dies, draw a card.', 'enchantment', ['Aura']).abilities,
    ).toMatchObject([{ kind: 'triggered', trigger: { kind: 'dies', what: { kind: 'attached' } } }]);
  });
});
