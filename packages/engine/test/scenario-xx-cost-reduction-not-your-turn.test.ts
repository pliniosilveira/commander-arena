// Geyser Drake, Naiad of Hidden Coves: "During turns other than yours, spells you cast cost {1} less to cast."
// Pins: CR 601.2f (the total cost is determined with the reductions), CR 604.2 and 611.3a (a static ability that applies only while its condition holds, read as the
// cost is determined), "you cast" (the spell of the active opponent is not reduced), with three seats: any turn of another player counts, not only the next one.
// Cards: the SYNTHETIC "Drake" and SYNTHETIC Plain Instant ({1}{U}) of this file and the basic lands.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const DRAKE = 'SYNTHETIC Off-Turn Drake';
const INSTANT = 'SYNTHETIC Plain Instant';

const drake = singleFaceCard({
  name: DRAKE,
  manaCost: ['2', 'U'],
  types: ['creature'],
  subtypes: ['Drake'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 3,
  oracleText: 'During turns other than yours, spells you cast cost {1} less to cast.',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'costReduction', spells: { controller: 'you' }, amount: 1 },
      condition: { kind: 'not', term: { kind: 'yourTurn' } },
    },
  ],
});

const instant = singleFaceCard({
  name: INSTANT,
  manaCost: ['1', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: you gain 1 life.',
  abilities: [],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

/** Seat 0 has the Drake, one Island and the instant in hand; seat `active` is the active player. */
function board(active: 0 | 1 | 2) {
  return scenario({ seats: 3 })
    .seat(0)
    .define(drake)
    .define(instant)
    .hand(INSTANT)
    .battlefield('Island', DRAKE)
    .library('Island', 'Island', 'Island')
    .seat(1)
    .hand(INSTANT)
    .battlefield('Island')
    .library('Island', 'Island', 'Island')
    .seat(2)
    .library('Island', 'Island', 'Island')
    .at('precombatMain', { active })
    .build();
}

describe('"During turns other than yours, spells you cast cost {1} less to cast."', () => {
  test("on an opponent's turn the {1}{U} instant costs {U}: the one Island pays it", () => {
    const g = board(1);
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(INSTANT, { pay: true });
    g.passAll();
    g.expect.zone(INSTANT, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('on the turn of the third player too', () => {
    const g = board(2);
    g.act(2).pass();
    g.act(0).cast(INSTANT, { pay: true });
    g.passAll();
    g.expect.zone(INSTANT, 'graveyard', { seat: 0 });
  });

  test('on its controller’s own turn it is not reduced: one Island cannot pay {1}{U}', () => {
    const g = board(0);
    expect(() => g.act(0).cast(INSTANT, { pay: true })).toThrow(/cannot pay|engine rejected/);
  });

  test('the spell of the active opponent is not reduced', () => {
    const g = board(1);
    expect(() => g.act(1).cast(INSTANT, { pay: true })).toThrow(/cannot pay|engine rejected/);
  });
});
