// "For each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless its controller has you draw a card" (Decoy Gambit,
// Arcane Maelstrom deck, group G9): a slot with one target for each opponent (`onePerOpponent`), then, as the spell resolves, each opponent whose creature is still a legal target chooses
// "you draw a card" or the return, one after the other, each knowing the choices before; once all have chosen the controller draws, and after that the creatures are returned together.
// Rulings (Scryfall, 2020-04-17): the next opponent in turn order chooses first (the opponent whose turn it is, on an opponent's turn); the draws come before the returns; an opponent with
// no target, or whose creature became an illegal target, cannot make you draw; a target that changes controller is no longer a legal target.
// Pins: CR 101.4 (APNAP order for simultaneous choices), CR 608.2b (a target that is illegal on resolution is not affected), CR 608.2d (an opponent makes the choice of another's effect),
// CR 115.1 and 601.2c (one target for each opponent), CR 102.2 (more than one opponent), CR 121.2 (draw), CR 400.3 (a creature returned goes to its owner's hand).
// The cards are SYNTHETIC (Decoy Gambit's AST under another name) and real fixtures (Serra Angel, Giant Spider, Grizzly Bears, Llanowar Elves, Typhoid Rats).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const GAMBIT = 'SYNTHETIC Decoy Trick';
const THEFT = 'SYNTHETIC Brief Theft';
const ANGEL = 'Serra Angel';
const SPIDER = 'Giant Spider';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const RATS = 'Typhoid Rats';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const T1 = { kind: 'target', id: 't1' } as const;

const gambit = syntheticCard(GAMBIT);

/** "Gain control of target creature." (an opponent takes a creature in response). */
const theft = singleFaceCard({
  name: THEFT,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Gain control of target creature.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: { kind: 'gainControl', objects: T1, duration: 'permanent' },
  },
});

/** Three seats: seat 0 casts the Gambit; seat 1 has an Angel and Bears; seat 2 a Spider. Seat 0 has the mana and a library to draw from. */
const board = (active = 0): ScenarioGame =>
  scenario({ seats: 3 })
    .seat(0)
    .define(gambit)
    .define(theft)
    .library(...LIBRARY)
    .hand(GAMBIT)
    .battlefield('Island', 'Island', 'Island')
    .seat(1)
    .define(theft)
    .library(...LIBRARY)
    .battlefield(ANGEL, BEARS, 'Island')
    .seat(2)
    .library(...LIBRARY)
    .battlefield(SPIDER)
    .at('precombatMain', { active })
    .build();

/** Seat 0 casts the Gambit at the creature of each opponent named, and every player passes until it resolves (the first opponent's question is then pending). */
const castAt = (g: ScenarioGame, ...targets: string[]): void => {
  g.act(0).cast(GAMBIT).targets(targets).pay();
  g.passAll();
};

/** The decision pending now: a `chooseOption` of the Gambit's question. */
const question = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'returnUnlessDraw') {
    throw new Error(`expected the Gambit's question, got ${d?.kind}`);
  }
  return d;
};

describe('Decoy Gambit: "for each opponent ... return that creature unless its controller has you draw a card"', () => {
  test('the card is valid', () => {
    expect(validateCard(gambit)).toEqual([]);
  });

  test('every opponent lets the creature return: both return together and nobody draws', () => {
    const g = board();
    castAt(g, ANGEL, SPIDER);
    g.expect.pending('chooseOption', 1);
    g.act(1).chooseOption('return');
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption('return');
    g.expect.zone(ANGEL, 'hand', { seat: 1 });
    g.expect.zone(SPIDER, 'hand', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('every opponent has you draw: you draw one card for each and no creature returns', () => {
    const g = board();
    castAt(g, ANGEL, SPIDER);
    g.act(1).chooseOption('draw');
    g.act(2).chooseOption('draw');
    g.expect.handSize(0, 2);
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
    g.expect.librarySize(0, LIBRARY.length - 2);
    g.expect.invariants();
  });

  test('each opponent chooses for themselves: one has you draw, the other lets the creature return', () => {
    const g = board();
    castAt(g, ANGEL, SPIDER);
    g.act(1).chooseOption('draw');
    g.act(2).chooseOption('return');
    g.expect.handSize(0, 1);
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'hand', { seat: 2 });
    g.expect.invariants();
  });

  test("the opponent who chooses second knows what the first chose, and each question is about that opponent's creature", () => {
    const g = board();
    castAt(g, ANGEL, SPIDER);
    const first = question(g);
    expect(first.seat).toBe(1);
    expect(first.options).toEqual(['draw', 'return']);
    expect(first.punisher?.object).toBe(g.id(ANGEL));
    expect(first.punisher?.earlier).toEqual([]);
    g.act(1).chooseOption('draw');
    const second = question(g);
    expect(second.seat).toBe(2);
    expect(second.punisher?.object).toBe(g.id(SPIDER));
    expect(second.punisher?.earlier).toEqual([{ seat: 1, draw: true }]);
    // Nothing happens until the last opponent has chosen: the draw and the return are made together after.
    g.expect.handSize(0, 0);
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
  });

  test("during an opponent's turn that opponent chooses first, then the next in turn order (CR 101.4)", () => {
    const g = board(2);
    // Seat 2 holds priority first in its own turn and passes it to seat 0, who casts the Gambit.
    g.pass(2);
    castAt(g, ANGEL, SPIDER);
    expect(question(g).seat).toBe(2);
    g.act(2).chooseOption('return');
    expect(question(g).seat).toBe(1);
    g.act(1).chooseOption('return');
    g.expect.zone(ANGEL, 'hand', { seat: 1 });
    g.expect.zone(SPIDER, 'hand', { seat: 2 });
  });

  test('with four seats the opponents choose in turn order from the next one, skipping an opponent with no target', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .define(gambit)
      .library(...LIBRARY)
      .hand(GAMBIT)
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ANGEL)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .battlefield(ELVES)
      .at('precombatMain', { active: 0 })
      .build();
    castAt(g, ANGEL, ELVES);
    expect(question(g).seat).toBe(1);
    g.act(1).chooseOption('draw');
    // Seat 2 had no creature to target: it is not asked, and it cannot make the controller draw.
    expect(question(g).seat).toBe(3);
    g.act(3).chooseOption('return');
    g.expect.handSize(0, 1);
    g.expect.handSize(2, 0);
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(ELVES, 'hand', { seat: 3 });
    g.expect.invariants();
  });

  test('an opponent whose creature was not chosen as a target is not asked and cannot have you draw', () => {
    const g = board();
    castAt(g, ANGEL);
    expect(question(g).seat).toBe(1);
    g.act(1).chooseOption('draw');
    g.expect.pending('priority');
    g.expect.handSize(0, 1);
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
  });

  test('"up to one": with no target at all nothing happens and nobody is asked', () => {
    const g = board();
    g.act(0).cast(GAMBIT).targets([]).pay();
    g.passAll();
    g.expect.handSize(0, 0);
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('a creature that changed controller is no longer a legal target: its old controller is not asked, the others are', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(gambit)
      .library(...LIBRARY)
      .hand(GAMBIT)
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .define(theft)
      .library(...LIBRARY)
      .hand(THEFT)
      .battlefield(ANGEL, 'Island')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(SPIDER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(GAMBIT).targets([ANGEL, SPIDER]).pay();
    g.pass(0);
    // Seat 1 takes the Spider of seat 2 in response (the Gambit's target of seat 2 is now controlled by seat 1).
    g.act(1).cast(THEFT).targets([SPIDER]).pay();
    g.passAll();
    g.passAll();
    // The Spider is no longer a creature "that player controls" for seat 2: only seat 1's Angel is asked about; the Spider is untouched.
    expect(question(g).seat).toBe(1);
    expect(question(g).punisher?.object).toBe(g.id(ANGEL));
    g.act(1).chooseOption('return');
    g.expect.pending('priority');
    g.expect.zone(ANGEL, 'hand', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('when every target is illegal the spell does nothing (CR 608.2b)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(gambit)
      .library(...LIBRARY)
      .hand(GAMBIT)
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ANGEL)
      .seat(2)
      .define(theft)
      .library(...LIBRARY)
      .hand(THEFT)
      .battlefield('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(GAMBIT).targets([ANGEL]).pay();
    g.pass(0);
    g.pass(1);
    g.act(2).cast(THEFT).targets([ANGEL]).pay();
    g.passAll();
    g.passAll();
    g.expect.pending('priority');
    g.expect.handSize(0, 0);
    g.expect.zone(ANGEL, 'battlefield', { seat: 2 });
  });

  test('the draws come first: the cards are drawn before the creatures return (CR 608.2c)', () => {
    const g = board();
    castAt(g, ANGEL, SPIDER);
    g.act(1).chooseOption('draw');
    g.act(2).chooseOption('return');
    const log = g.eventsSince(0);
    const drawn = log.findIndex((e) => e.kind === 'cardDrawn' && e.seat === 0);
    const returned = log.findIndex(
      (e) => e.kind === 'zoneChanged' && e.fromZone === 'battlefield' && e.toZone === 'hand',
    );
    expect(drawn).toBeGreaterThan(-1);
    expect(returned).toBeGreaterThan(drawn);
  });

  test("a creature an opponent took returns to its owner's hand, not to the hand of its controller", () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(gambit)
      .library(...LIBRARY)
      .hand(GAMBIT)
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(RATS)
      .seat(2)
      .define(theft)
      .library(...LIBRARY)
      .hand(THEFT)
      .battlefield('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.pass(0);
    g.pass(1);
    g.act(2).cast(THEFT).targets([RATS]).pay();
    g.passAll();
    g.expect.zone(RATS, 'battlefield', { seat: 2 });
    g.act(0).cast(GAMBIT).targets([RATS]).pay();
    g.passAll();
    // Seat 2 controls the Rats now: it is the one asked, and the Rats go back to seat 1, its owner (CR 400.3).
    expect(question(g).seat).toBe(2);
    g.act(2).chooseOption('return');
    g.expect.zone(RATS, 'hand', { seat: 1 });
    g.expect.invariants();
  });
});
