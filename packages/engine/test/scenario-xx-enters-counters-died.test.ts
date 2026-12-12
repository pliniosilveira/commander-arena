// Sautekh Immortal: "~ enters with a +1/+1 counter on it for each creature that died this turn." Pins: CR 614.12 (the counters are counted as the permanent enters), CR 700.4 (a
// creature dies when it is put into a graveyard from the battlefield). The creature is SYNTHETIC.
import { describe, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const IMMORTAL = singleFace({
  name: 'SYNTHETIC Counting Immortal',
  manaCost: ['1'],
  types: ['artifact', 'creature'],
  subtypes: ['Necron'],
  colors: [],
  colorIdentity: [],
  power: 0,
  toughness: 1,
  oracleText: 'SYNTHETIC: enters with a +1/+1 counter on it for each creature that died this turn.',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'entersWithCounters',
        counter: '+1/+1',
        count: { kind: 'diedThisTurn', types: ['creature'], controller: 'any' },
      },
    },
  ],
});

function build() {
  return scenario()
    .define(IMMORTAL)
    .seat(0)
    .hand(IMMORTAL.name, 'Lightning Bolt')
    .battlefield('Mountain', 'Mountain')
    .seat(1)
    .battlefield('Grizzly Bears')
    .build();
}

describe('enters with a counter for each creature that died this turn (CR 614.12, 700.4)', () => {
  test('after a creature died: one counter', () => {
    const g = build();
    g.act(0).cast('Lightning Bolt', { targets: [{ name: 'Grizzly Bears' }], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.act(0).cast(IMMORTAL.name, { pay: true });
    g.passAll();
    g.expect.counters(IMMORTAL.name, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('with no creature died: no counters', () => {
    const g = build();
    g.act(0).cast(IMMORTAL.name, { pay: true });
    g.passAll();
    g.expect.zone(IMMORTAL.name, 'battlefield', { seat: 0 });
    g.expect.counters(IMMORTAL.name, {});
  });
});
