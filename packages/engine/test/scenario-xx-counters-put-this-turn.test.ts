// Beast, Erudite Aerialist: "As long as you've put one or more +1/+1 counters on Beast this turn, he has flying." (`counterPutOnThisThisTurn` with `by: 'you'`, read by `derive`).
// Pins: CR 122.6 (counters put on a permanent this turn, by the player who put them), CR 611.3a and 613.1f (a static ability that grants a keyword in layer 6 while a condition holds),
// "you've put": a counter an opponent puts on it, or one that went on another creature, does not count, with 3 seats too; and the turn log starts afresh each turn.
// Cards: the SYNTHETIC "Aerialist" and SYNTHETIC Grow of this file, the real Grizzly Bears and the basic lands.
import { describe, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const AERIALIST = 'SYNTHETIC Counter Aerialist';
const GROW = 'SYNTHETIC Grow';
const BEARS = 'Grizzly Bears';

const aerialist = singleFaceCard({
  name: AERIALIST,
  manaCost: ['3', 'G'],
  types: ['creature'],
  subtypes: ['Mutant', 'Scientist', 'Hero'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 3,
  toughness: 3,
  oracleText:
    "As long as you've put one or more +1/+1 counters on this creature this turn, it has flying.",
  abilities: [
    {
      kind: 'static',
      static: { kind: 'grantKeyword', subject: { kind: 'this' }, keyword: { kind: 'flying' } },
      condition: { kind: 'counterPutOnThisThisTurn', counter: '+1/+1', by: 'you' },
    },
  ],
});

const grow = singleFaceCard({
  name: GROW,
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'Put a +1/+1 counter on target creature.',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    ],
    effect: {
      kind: 'addCounters',
      objects: { kind: 'target', id: 't1' },
      counter: '+1/+1',
      count: 1,
    },
  },
});

function board(seats = 2): ScenarioGame {
  let b = scenario({ seats })
    .define(aerialist)
    .define(grow)
    .seat(0)
    .hand(GROW)
    .battlefield(AERIALIST, BEARS)
    .pool('G')
    .library(...Array.from({ length: 12 }, () => 'Forest'))
    .seat(1)
    .hand(GROW)
    .pool('G')
    .library(...Array.from({ length: 12 }, () => 'Forest'));
  if (seats > 2) b = b.seat(2).library(...Array.from({ length: 12 }, () => 'Forest'));
  return b.at('precombatMain', { active: 0 }).build();
}

describe('"As long as you\'ve put one or more +1/+1 counters on ~ this turn, ~ has flying."', () => {
  test('it has no flying before a counter is put on it', () => {
    const g = board();
    g.expect.derived(AERIALIST, { keywords: [] });
  });

  test('a counter its controller put on it gives it flying', () => {
    const g = board();
    g.act(0).cast(GROW, { targets: [AERIALIST], pay: true });
    g.passAll();
    g.expect.derived(AERIALIST, { keywords: ['flying'] });
  });

  test('the flying lasts through the turn and ends with it: the counter stays, the turn log does not', () => {
    const g = board();
    g.act(0).cast(GROW, { targets: [AERIALIST], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.expect.derived(AERIALIST, { keywords: ['flying'] });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.counters(AERIALIST, { '+1/+1': 1 });
    g.expect.derived(AERIALIST, { keywords: [] });
  });

  test('a counter the controller put on another creature does not', () => {
    const g = board();
    g.act(0).cast(GROW, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.derived(AERIALIST, { keywords: [] });
  });

  test('a counter an opponent put on it does not, with three seats too', () => {
    for (const seats of [2, 3]) {
      let b = scenario({ seats })
        .define(aerialist)
        .define(grow)
        .seat(0)
        .battlefield(AERIALIST)
        .library(...Array.from({ length: 12 }, () => 'Forest'))
        .seat(1)
        .hand(GROW)
        .pool('G')
        .library(...Array.from({ length: 12 }, () => 'Forest'));
      if (seats > 2) b = b.seat(2).library(...Array.from({ length: 12 }, () => 'Forest'));
      const g = b.at('precombatMain', { active: 1 }).build();
      g.act(1).cast(GROW, { targets: [AERIALIST], pay: true });
      g.passAll();
      g.expect.counters(AERIALIST, { '+1/+1': 1 });
      g.expect.derived(AERIALIST, { keywords: [] });
    }
  });
});
