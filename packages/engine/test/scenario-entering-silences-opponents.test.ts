// "Permanents entering don't cause abilities of permanents your opponents control to trigger." (`entersDontTrigger` with `abilitiesOfOpponents`, CR 603.6a). Only who controls the
// permanent that has the ability matters, not who controls the permanent entering. Three seats, so "opponents" is more than one player. Cards: SYNTHETIC, defined here and in
// src/cards/fixtures/synthetic-yarok.ts.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { checkInvariants, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { settle } from './meld-helpers';

const MACHINE = 'SYNTHETIC Quiet Mother';
const WATCHER = 'SYNTHETIC Entry Watcher'; // artifact: whenever a creature enters, gain 1 life
const ENTERER = 'SYNTHETIC Plain Enterer'; // {1} 1/1: when it enters, gain 1 life
const BEAR = 'SYNTHETIC Quiet Bear'; // {1} 1/1

const machine = singleFace({
  name: MACHINE,
  manaCost: ['1'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 4,
  toughness: 7,
  oracleText:
    "Permanents entering don't cause abilities of permanents your opponents control to trigger.",
  abilities: [
    {
      kind: 'static',
      static: { kind: 'entersDontTrigger', filter: {}, abilitiesOfOpponents: true },
    },
  ],
});

const FILLER = Array.from({ length: 12 }, () => 'Plains');

function game(
  caster: number,
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
): ScenarioGame {
  return configure(
    scenario({ seats: 3 })
      .define(machine)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER),
  )
    .at('precombatMain', { active: caster, turn: 1 })
    .build();
}

const life = (g: ScenarioGame, seat: number): number | undefined => g.state.seats[seat]?.life;

describe("permanents entering don't trigger the opponents' permanents", () => {
  test('the card is valid', () => {
    expect(validateCard(machine)).toEqual([]);
  });

  test("an opponent's own enters ability does not trigger, the controller's does", () => {
    const g = game(1, (b) =>
      b.seat(0).battlefield(MACHINE).seat(1).battlefield('Island').hand(ENTERER),
    );
    g.act(1).cast(ENTERER, { pay: true });
    settle(g);
    expect(life(g, 1)).toBe(20);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('watchers of both other players stay silent and its controller keeps theirs, whoever casts', () => {
    const g = game(0, (b) =>
      b
        .seat(0)
        .battlefield(MACHINE, WATCHER, 'Island')
        .hand(BEAR)
        .seat(1)
        .battlefield(WATCHER)
        .seat(2)
        .battlefield(WATCHER),
    );
    g.act(0).cast(BEAR, { pay: true });
    settle(g);
    expect([life(g, 0), life(g, 1), life(g, 2)]).toEqual([21, 20, 20]);
  });

  test('without it every watcher triggers', () => {
    const g = game(0, (b) =>
      b.seat(0).battlefield(WATCHER, 'Island').hand(BEAR).seat(1).battlefield(WATCHER),
    );
    g.act(0).cast(BEAR, { pay: true });
    settle(g);
    expect([life(g, 0), life(g, 1)]).toEqual([21, 21]);
  });

  test("it stops the opponents' watchers as it enters itself", () => {
    const g = game(0, (b) =>
      b.seat(0).battlefield('Island').hand(MACHINE).seat(1).battlefield(WATCHER),
    );
    g.act(0).cast(MACHINE, { pay: true });
    settle(g);
    expect(life(g, 1)).toBe(20);
  });
});
