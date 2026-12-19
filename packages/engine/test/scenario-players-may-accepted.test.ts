// `PlayerSelector` `actedThisWay` with `act: 'accepted'`: "Each player may shuffle their hand and graveyard into their library. Each player who does draws seven cards." (Step Between
// Worlds). Pins: CR 101.4 (every player answers in APNAP order, knowing the earlier answers, before anything happens), CR 608.2d (the "may" of each player), CR 701.24 (shuffle), CR 121.1
// (draw). Rulings: players decide in turn order starting with the active player, then all who chose shuffle and draw; a player with no cards in hand or graveyard may still choose it and
// draws seven. The card is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing';

const SHUFFLE_IN: Effect = {
  kind: 'sequence',
  effects: [
    {
      kind: 'moveToZone',
      objects: { kind: 'each', filter: { zone: 'hand', controller: 'you' } },
      to: 'library',
    },
    {
      kind: 'moveToZone',
      objects: { kind: 'each', filter: { zone: 'graveyard', controller: 'you' } },
      to: 'library',
    },
    { kind: 'shuffle', player: { kind: 'you' } },
  ],
};

const STEP = singleFace({
  name: 'SYNTHETIC Step Aside',
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Each player may shuffle their hand and graveyard into their library. Each player who does draws seven cards.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'playersMay',
          players: { kind: 'eachPlayer' },
          runsAs: 'chooser',
          effect: SHUFFLE_IN,
        },
        { kind: 'draw', player: { kind: 'actedThisWay', act: 'accepted' }, count: 7 },
      ],
    },
  },
});

const LIB = Array.from({ length: 20 }, () => 'Island');

type Game = ReturnType<ReturnType<typeof scenario>['build']>;
const count = (g: Game, zone: string, seat: number) =>
  Object.values(g.state.objects).filter((o) => o.zone === zone && o.owner === seat).length;

/** Seat 0 casts the spell; every seat has two cards in hand (seat 0: one besides the spell) and two in the graveyard. */
function table(seats = 2) {
  let b = scenario({ seats })
    .define(STEP)
    .seat(0)
    .library(...LIB)
    .battlefield('Island')
    .hand(STEP.name, 'Forest')
    .graveyard('Forest', 'Forest');
  for (let s = 1; s < seats; s++) {
    b = b
      .seat(s)
      .library(...LIB)
      .hand('Forest', 'Forest')
      .graveyard('Forest', 'Forest');
  }
  const g = b.build();
  g.advanceTo('precombatMain');
  g.act(0).cast(STEP.name).pay();
  for (let s = 0; s < seats; s++) g.pass();
  return g;
}

describe('each player may ...; each player who does draws seven cards', () => {
  test('the definition is valid, and the selector needs a playersMay before it', () => {
    expect(validateCard(STEP)).toEqual([]);
    const face = STEP.faces[0];
    if (face?.spell == null) throw new Error('no spell');
    const alone = {
      ...STEP,
      faces: [
        {
          ...face,
          spell: {
            effect: { kind: 'draw', player: { kind: 'actedThisWay', act: 'accepted' }, count: 7 },
          },
        },
      ],
    } as never;
    expect(
      validateCard(alone)
        .map((i) => i.message)
        .join('|'),
    ).toContain('playersMay');
  });

  test('both accept: each shuffles hand and graveyard in and draws seven', () => {
    const g = table();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    for (const seat of [0, 1]) {
      expect(count(g, 'hand', seat)).toBe(7);
      expect(count(g, 'graveyard', seat)).toBe(seat === 0 ? 1 : 0); // seat 0: the spell itself
    }
    g.expect.invariants();
  });

  test('one declines: that player keeps hand and graveyard and draws nothing', () => {
    const g = table();
    g.act(0).accept();
    g.act(1).decline();
    expect(count(g, 'hand', 0)).toBe(7);
    expect(count(g, 'hand', 1)).toBe(2);
    expect(count(g, 'graveyard', 1)).toBe(2);
    expect(count(g, 'library', 1)).toBe(LIB.length);
  });

  test('four players answer in turn order before anything happens (CR 101.4)', () => {
    const g = table(4);
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.pending('confirmOptional', 2);
    // Nothing has moved yet: seat 1 still holds its hand.
    expect(count(g, 'hand', 1)).toBe(2);
    g.act(2).decline();
    g.expect.pending('confirmOptional', 3);
    g.act(3).accept();
    expect([0, 1, 2, 3].map((s) => count(g, 'hand', s))).toEqual([1, 7, 2, 7]);
    expect(count(g, 'library', 1)).toBe(LIB.length + 4 - 7);
  });

  test('a player with no cards in hand or graveyard may still accept, and draws seven (ruling)', () => {
    const g = scenario()
      .define(STEP)
      .seat(0)
      .library(...LIB)
      .battlefield('Island')
      .hand(STEP.name)
      .seat(1)
      .library(...LIB)
      .build();
    g.advanceTo('precombatMain');
    g.act(0).cast(STEP.name).pay();
    g.pass();
    g.pass();
    g.act(0).accept();
    g.act(1).accept();
    expect(count(g, 'hand', 0)).toBe(7);
    expect(count(g, 'hand', 1)).toBe(7);
  });
});
