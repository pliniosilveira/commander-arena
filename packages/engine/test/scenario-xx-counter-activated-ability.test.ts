// Voidmage Husher: "When this creature enters, counter target activated ability." (the stack filter `stackKind: 'activatedAbility'`).
// Pins: CR 113.3b and 602.1 (an activated ability is put on the stack when it is activated), CR 701.6a (a countered ability is removed from the stack and does nothing), CR 115.1 and
// 603.3d (the trigger's target is chosen as it is put on the stack), CR 605.3b (a mana ability never uses the stack, so it is never a target): a triggered ability and a spell are not
// legal targets; with three seats, the ability of any player may be countered.
// Cards: the SYNTHETIC "Husher", SYNTHETIC Pinging Rod ({1}, {T}: 1 damage to target player), SYNTHETIC Pinging Scout (enters: 1 damage to target player) and SYNTHETIC Plain Instant of
// this file, and the basic lands.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const HUSHER = 'SYNTHETIC Quiet Husher';
const ROD = 'SYNTHETIC Pinging Rod';
const SCOUT = 'SYNTHETIC Pinging Scout';
const INSTANT = 'SYNTHETIC Plain Instant';
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

const PLAYER_TARGET = { id: 't1', what: { kind: 'player', filter: 'any' } } as const;
const PING = { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } } as const;

const husher = singleFaceCard({
  name: HUSHER,
  manaCost: ['U'],
  types: ['creature'],
  subtypes: ['Human', 'Wizard'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 2,
  oracleText: 'Flash\nWhen this creature enters, counter target activated ability.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flash' } },
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'stack', stackKind: 'activatedAbility' } },
        },
      ],
      effect: { kind: 'counter', objects: { kind: 'target', id: 't1' } },
    },
  ],
});

const rod = singleFaceCard({
  name: ROD,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: '{1}, {T}: ~ deals 1 damage to target player.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
      targets: [PLAYER_TARGET],
      effect: PING,
    },
  ],
});

const scout = singleFaceCard({
  name: SCOUT,
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Scout'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: 'When ~ enters, it deals 1 damage to target player.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [PLAYER_TARGET],
      effect: PING,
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

/** Seat 0 holds the Husher and an Island; the active seat 1 has the Rod, the Scout, the instant and lands. */
function board() {
  return scenario({ seats: 3 })
    .define(husher)
    .define(rod)
    .define(scout)
    .define(instant)
    .seat(0)
    .library(...LIBRARY)
    .hand(HUSHER)
    .battlefield('Island')
    .seat(1)
    .library(...LIBRARY)
    .hand(SCOUT, INSTANT)
    .battlefield(ROD, 'Island', 'Island', 'Island')
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 1 })
    .build();
}

test('the card is valid', () => {
  expect(validateCard(husher)).toEqual([]);
});

describe('"counter target activated ability" (CR 701.6a)', () => {
  test('cast in response, its trigger counters the activated ability of an opponent: no damage', () => {
    const g = board();
    g.act(1).activate(ROD, { targets: [{ player: 2 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(HUSHER, { pay: true });
    g.pass();
    g.pass();
    g.pass();
    // The Husher's trigger, aimed at the one legal target (the Rod's ability), is on top of it.
    g.expect.stack([`${HUSHER} (ability)`, `${ROD} (ability)`]);
    g.passAll();
    g.expect.life(2, 40);
    g.expect.stack([]);
    g.expect.invariants();
  });

  test('a triggered ability is not a legal target: with only one on the stack the trigger is removed (CR 603.3d)', () => {
    const g = board();
    g.act(1).cast(SCOUT, { pay: true });
    g.passAll();
    g.act(1).chooseTargets({ player: 2 });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(HUSHER, { pay: true });
    g.passAll();
    // The Husher's trigger had no legal target: only the Scout's trigger is left, and it resolves.
    g.passAll();
    g.expect.life(2, 39);
  });

  test('a spell is not a legal target: the trigger is removed and the spell resolves', () => {
    const g = board();
    g.act(1).cast(INSTANT, { pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(HUSHER, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.life(1, 41);
    g.expect.stack([]);
  });
});
