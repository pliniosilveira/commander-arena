// Edgar, Moonlit Sovereign: "At the beginning of your end step, if you didn't cast a spell this turn, put two +1/+1 counters on Edgar."
// Pins: CR 603.4 (an intervening if, read as the end step begins and again as the ability resolves), CR 601.2i (a spell counts once it is cast, from any zone), "you" (the spell of an
// opponent cast on this turn does not count, with three seats).
// Cards: the SYNTHETIC "Sovereign" and SYNTHETIC Plain Instant ({U}) of this file and the basic lands.
import { describe, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SOVEREIGN = 'SYNTHETIC Quiet Sovereign';
const INSTANT = 'SYNTHETIC Plain Instant';
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

const sovereign = singleFaceCard({
  name: SOVEREIGN,
  manaCost: ['3', 'G', 'G'],
  types: ['creature'],
  subtypes: ['Werewolf', 'Noble'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 4,
  toughness: 4,
  oracleText:
    "At the beginning of your end step, if you didn't cast a spell this turn, put two +1/+1 counters on ~.",
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'you' },
      interveningIf: { kind: 'not', term: { kind: 'spellsCastThisTurn', atLeast: 1 } },
      effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 2 },
    },
  ],
});

const instant = singleFaceCard({
  name: INSTANT,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: you gain 1 life.',
  abilities: [],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

function board() {
  return scenario({ seats: 3 })
    .seat(0)
    .define(sovereign)
    .define(instant)
    .library(...LIBRARY)
    .hand(INSTANT)
    .battlefield(SOVEREIGN, 'Island')
    .seat(1)
    .library(...LIBRARY)
    .hand(INSTANT)
    .battlefield('Island')
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('"if you didn\'t cast a spell this turn" (CR 603.4)', () => {
  test('no spell cast this turn: two counters at the end step', () => {
    const g = board();
    g.advanceTo('end');
    g.passAll();
    g.expect.counters(SOVEREIGN, { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('its controller cast a spell: no counter', () => {
    const g = board();
    g.act(0).cast(INSTANT, { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.counters(SOVEREIGN, {});
  });

  test("an opponent's spell on this turn does not count, with three seats", () => {
    const g = board();
    g.act(0).pass();
    g.act(1).cast(INSTANT, { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.counters(SOVEREIGN, { '+1/+1': 2 });
  });
});
