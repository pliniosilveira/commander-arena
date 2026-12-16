// Faceless Menace deck (issue 202), group B: "When this creature is turned face up, you may exchange control of target creature you control and target creature an opponent controls."
// read from the Oracle text of Chromeshell Crab and run by the engine. Pins: CR 701.12a, 701.12b (the exchange is made whole or not at all; the same player controlling both does
// nothing), 613.1b (layer 2), 115.1 (two targets chosen as the trigger goes on the stack), 608.2b (a target that is no longer legal), 701.40b and 708.8 (the trigger of being turned
// face up). The creatures other than the Crab are real cards; the control spell of the response tests is SYNTHETIC (synthetic-control.ts).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const CRAB_CARD = real('Chromeshell Crab');
const CRAB = CRAB_CARD.name;
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const ISAMARU = 'Isamaru, Hound of Konda';
const BOLT = 'Lightning Bolt';
const SNATCH = 'SYNTHETIC Snatch Creature'; // {1}{R} instant: gain control of target creature until end of turn
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;
type Game = ReturnType<Builder['build']>;

/** Seat 0 has the face-down Crab and five Islands for its morph cost {4}{U}, plus whatever `mine` adds; seat 1 has `theirs`. */
function game(mine: (b: Builder) => Builder, theirs: (b: Builder) => Builder = (b) => b): Game {
  return theirs(
    mine(
      scenario()
        .define(CRAB_CARD)
        .seat(0)
        .life(20)
        .library(...FILLER)
        .battlefield(CRAB, { faceDown: 'morph' })
        .battlefield('Island', { count: 5 }),
    )
      .seat(1)
      .life(20)
      .library(...FILLER),
  )
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

/** The Crab is turned face up and its trigger goes on the stack with the two targets chosen. */
function trigger(g: Game, mine: string, theirs: string): void {
  g.act(0).turnFaceUp(CRAB, { pay: true });
  g.act(0).chooseTargets(mine, theirs);
}

describe('Chromeshell Crab is read completely', () => {
  test('a turned-face-up trigger with two target slots and an optional exchange of them', () => {
    const ability = CRAB_CARD.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'turnedFaceUp' },
      optional: true,
      effect: {
        kind: 'exchangeControl',
        first: { kind: 'target', id: 't1' },
        second: { kind: 'target', id: 't2' },
      },
    });
    const targets = (ability as { targets?: readonly { id: string }[] }).targets ?? [];
    expect(targets.map((t) => t.id)).toEqual(['t1', 't2']);
  });
});

describe('the exchange (CR 701.12a, 701.12b, 613.1b)', () => {
  test('you exchange a creature of yours with one of your opponent, and it is the controller who changed', () => {
    const g = game(
      (b) => b.battlefield(BEARS),
      (b) => b.battlefield(ANGEL),
    );
    trigger(g, BEARS, ANGEL);
    g.expect.stack([`${CRAB} (ability)`]);
    g.passAll();
    g.act(0).accept();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(CRAB, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the Crab may be its own target (the ruling of 2004-10-04)', () => {
    const g = game(
      (b) => b,
      (b) => b.battlefield(ANGEL).battlefield(ISAMARU),
    );
    trigger(g, CRAB, ANGEL);
    g.passAll();
    g.act(0).accept();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.zone(CRAB, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('"you may": declining leaves both creatures where they are', () => {
    const g = game(
      (b) => b.battlefield(BEARS),
      (b) => b.battlefield(ANGEL),
    );
    trigger(g, BEARS, ANGEL);
    g.passAll();
    g.act(0).decline();
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('the second target is a creature an opponent controls: with three seats, either opponent', () => {
    const g = scenario({ seats: 3 })
      .define(CRAB_CARD)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(CRAB, { faceDown: 'morph' })
      .battlefield('Island', { count: 5 })
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(ANGEL)
      .seat(2)
      .library(...FILLER)
      .battlefield(ISAMARU)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    trigger(g, BEARS, ISAMARU);
    g.passAll();
    g.act(0).accept();
    g.expect.zone(ISAMARU, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('a creature of your own is not a legal second target: with no creature of an opponent the ability is not put on the stack (CR 603.3d)', () => {
    const g = game((b) => b.battlefield(BEARS).battlefield(ISAMARU));
    g.act(0).turnFaceUp(CRAB, { pay: true });
    g.expect.stack([]);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ISAMARU, 'battlefield', { seat: 0 });
  });
});

describe('the exchange is made whole or not at all (CR 701.12a, 608.2b)', () => {
  const response = (g: Game, name: string, target: string) => {
    g.act(0).pass();
    g.act(1).cast(name, { targets: [target], pay: true });
    g.passAll();
  };

  test('a target that is gone as the ability resolves: nothing is exchanged', () => {
    const g = game(
      (b) => b.battlefield(BEARS),
      (b) => b.hand(BOLT).battlefield('Mountain').battlefield(ISAMARU),
    );
    trigger(g, BEARS, ISAMARU);
    response(g, BOLT, ISAMARU);
    g.expect.zone(ISAMARU, 'graveyard');
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('you no longer control your creature: nothing is exchanged', () => {
    const g = game(
      (b) => b.battlefield(BEARS),
      (b) => b.hand(SNATCH).battlefield('Mountain', { count: 2 }).battlefield(ANGEL),
    );
    trigger(g, BEARS, ANGEL);
    response(g, SNATCH, BEARS);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('with three seats, a third player took your creature: the exchange does not happen between them and the other opponent', () => {
    const g = scenario({ seats: 3 })
      .define(CRAB_CARD)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(CRAB, { faceDown: 'morph' })
      .battlefield('Island', { count: 5 })
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(ANGEL)
      .seat(2)
      .library(...FILLER)
      .hand(SNATCH)
      .battlefield('Mountain', { count: 2 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    trigger(g, BEARS, ANGEL);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(SNATCH, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('the opponent creature is now yours too: nothing happens (CR 701.12b)', () => {
    const g = game(
      (b) => b.hand(SNATCH).battlefield(BEARS).battlefield('Mountain', { count: 2 }),
      (b) => b.battlefield(ANGEL),
    );
    trigger(g, BEARS, ANGEL);
    g.act(0).cast(SNATCH, { targets: [ANGEL], pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});
