// "If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time." (Krang, the All-Powerful):
// the static `doubleTriggers` with the cause `cardDrawn` (CR 603.2d, 121.1). Pins: a draw trigger of a permanent of the doubler's controller triggers twice, whoever draws;
// a draw trigger of another player's permanent does not; another event does not; two doublers make three. Played with three seats.
// The doubler is SYNTHETIC, defined in this file; the watchers and the Cantrip are fixtures of the drawn-trigger tests.
import { describe, expect, test } from 'vitest';
import { checkInvariants, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const CANTRIP = 'SYNTHETIC Cantrip';
const ANY_WATCHER = 'SYNTHETIC Any Draw Watcher';
const CAST_WATCHER = 'SYNTHETIC Rival Watcher'; // whenever an opponent casts a spell, you gain 1 life
const DOUBLER = 'SYNTHETIC Draw Doubler';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const doubler = singleFaceCard({
  name: DOUBLER,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'If a player drawing a card causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'doubleTriggers',
        subject: { kind: 'filter', filter: { controller: 'you' } },
        cause: { kind: 'cardDrawn' },
      },
    },
  ],
});

/** Three seats; seat 1 (active) has a Cantrip and an Island; `mine` is seat 0's battlefield, `others` seat 2's. */
function game(mine: readonly string[], others: readonly string[] = []) {
  return scenario({ seats: 3 })
    .define(doubler)
    .seat(0)
    .life(20)
    .library(...FILLER)
    .battlefield(...mine)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .hand(CANTRIP)
    .battlefield('Island')
    .seat(2)
    .life(20)
    .library(...FILLER)
    .battlefield(...others)
    .at('precombatMain', { active: 1, turn: 4 })
    .build();
}

type G = ReturnType<typeof game>;

/** Seat 1 casts the Cantrip; it resolves (all seats pass) and its draw has triggered what it will. */
function cantrip(g: G): void {
  g.act(1).cast({ name: CANTRIP, zone: 'hand', seat: 1, nth: 0 }, { pay: true });
  g.pass();
  g.pass();
  g.pass();
}

describe('the doubler is valid', () => {
  test('validateCard', () => {
    expect(validateCard(doubler)).toEqual([]);
  });
});

describe('a player drawing a card causes a trigger (CR 603.2d, 121.1)', () => {
  test('without the doubler the watcher triggers once', () => {
    const g = game([ANY_WATCHER]);
    cantrip(g);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.expect.life(0, 21);
  });

  test('with the doubler it triggers twice, though another player drew', () => {
    const g = game([ANY_WATCHER, DOUBLER]);
    cantrip(g);
    expect(g.state.stack).toHaveLength(2);
    g.passAll();
    g.expect.life(0, 22);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('two doublers make three triggers', () => {
    const g = game([ANY_WATCHER, DOUBLER, DOUBLER]);
    cantrip(g);
    expect(g.state.stack).toHaveLength(3);
    g.passAll();
    g.expect.life(0, 23);
  });

  test('the doubler does not double the watcher of another player', () => {
    const g = game([DOUBLER], [ANY_WATCHER]);
    cantrip(g);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.expect.life(2, 21);
  });

  test('it does not double a trigger of another event (the cast of the spell)', () => {
    const g = game([CAST_WATCHER, DOUBLER]);
    g.act(1).cast({ name: CANTRIP, zone: 'hand', seat: 1, nth: 0 }, { pay: true });
    expect(g.state.stack).toHaveLength(2); // the Cantrip and one cast trigger
    g.passAll();
    g.expect.life(0, 21);
  });
});
