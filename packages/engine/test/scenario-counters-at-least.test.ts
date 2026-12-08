// "Put a +1/+1 counter on target creature. Then if that creature has three or more +1/+1 counters on it, you gain 3 life" (Hadana's Climb shape): `ObjectFilter.countersAtLeast` read by an
// `objectMatches` condition of a conditional effect, after the counter went on. Pins: CR 122.1 (counters), CR 608.2c (the instructions are followed in order, the condition is read when it
// comes up), CR 113.7a (the object as it is or as it last was). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCardStructure } from '../src/index';
import { scenario } from '../src/testing/index';

const T1 = { kind: 'target', id: 't1' } as const;

const BOOST = singleFace({
  name: 'SYNTHETIC Counter Gauge',
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    'Put a +1/+1 counter on target creature. Then if that creature has three or more +1/+1 counters on it, you gain 3 life.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'addCounters', objects: T1, counter: '+1/+1', count: 1 },
        {
          kind: 'conditional',
          condition: {
            kind: 'objectMatches',
            of: T1,
            filter: { countersAtLeast: { counter: '+1/+1', count: 3 } },
          },
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
        },
      ],
    },
  },
});

const cast = (counters: Record<string, number>) => {
  const g = scenario()
    .define(BOOST)
    .seat(0)
    .hand(BOOST.name)
    .battlefield('Forest')
    .battlefield('Grizzly Bears', { counters, label: 'bears' })
    .seat(1)
    .build();
  const life = g.state.seats[0]?.life ?? 0;
  g.act(0).cast(BOOST.name, { pay: true, targets: ['bears'] });
  g.passAll();
  return { g, life };
};

describe('three or more +1/+1 counters on the creature, after the counter this spell put on', () => {
  test('the definition is well formed', () => {
    expect(validateCardStructure(BOOST)).toEqual([]);
  });

  test('two counters and the new one: three, so the life is gained', () => {
    const { g, life } = cast({ '+1/+1': 2 });
    expect(g.state.seats[0]?.life).toBe(life + 3);
  });

  test('one counter and the new one: two, nothing is gained', () => {
    const { g, life } = cast({ '+1/+1': 1 });
    expect(g.state.seats[0]?.life).toBe(life);
  });

  test('counters of another kind do not count', () => {
    const { g, life } = cast({ '-1/-1': 5, stun: 2 });
    expect(g.state.seats[0]?.life).toBe(life);
  });

  test('more than three counts too', () => {
    const { g, life } = cast({ '+1/+1': 4 });
    expect(g.state.seats[0]?.life).toBe(life + 3);
  });
});
