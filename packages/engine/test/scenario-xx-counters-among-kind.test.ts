// "~ enters with a +1/+1 counter on it for each +1/+1 counter among other creatures you control" (Ascendant Acolyte, CR 122.1, 614.12, 608.2c): an `aggregate` of the stat
// `counters` with a `counter` kind adds only the counters of that kind on the objects the filter names, counted as the permanent enters, without it. The creature is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ACOLYTE = singleFace({
  name: 'SYNTHETIC Counter Mirror',
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText:
    'SYNTHETIC: enters with a +1/+1 counter for each +1/+1 counter among other creatures you control.',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'entersWithCounters',
        counter: '+1/+1',
        count: {
          kind: 'aggregate',
          how: 'total',
          stat: 'counters',
          counter: '+1/+1',
          filter: { types: ['creature'], controller: 'you', other: true },
        },
      },
    },
  ],
});

function build() {
  return scenario()
    .define(ACOLYTE)
    .seat(0)
    .hand(ACOLYTE.name)
    .battlefield('Island')
    .battlefield('Grizzly Bears', { counters: { '+1/+1': 2, charge: 3 } })
    .battlefield('Grizzly Bears', { counters: { '+1/+1': 1 } })
    .seat(1)
    .battlefield('Grizzly Bears', { counters: { '+1/+1': 4 } })
    .build();
}

describe('an aggregate of counters of one kind', () => {
  test('counts only that kind, on your other creatures', () => {
    const g = build();
    g.act(0).cast(ACOLYTE.name, { pay: true });
    g.passAll();
    g.expect.counters(ACOLYTE.name, { '+1/+1': 3 });
    g.expect.invariants();
  });

  test('is valid with the stat counters and invalid with another stat', () => {
    const card = (stat: string) => {
      const base = syntheticCard('SYNTHETIC Plain Zombie');
      const [face] = base.faces;
      if (face === undefined) throw new Error('no face');
      const count = { kind: 'aggregate', how: 'total', stat, counter: '+1/+1', filter: {} };
      const ability = {
        kind: 'replacement',
        replacement: { kind: 'entersWithCounters', counter: '+1/+1', count },
      };
      return { ...base, faces: [{ ...face, abilities: [ability] }] } as never;
    };
    expect(validateCard(card('counters')).map((i) => i.message)).toEqual([]);
    expect(
      validateCard(card('power'))
        .map((i) => i.message)
        .join(' '),
    ).toContain('counter');
  });
});
