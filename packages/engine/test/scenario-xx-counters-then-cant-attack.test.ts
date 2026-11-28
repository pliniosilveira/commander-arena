// Orzhov Advokist, as an engine AST on a SYNTHETIC card: "At the beginning of your upkeep, each player may put two +1/+1 counters on a creature they control. If a player does, creatures
// that player controls can't attack you or planeswalkers you control until your next turn." Run at three and four seats.
// Pins: CR 101.4 (each player answers in turn order), CR 608.2c ("if a player does" is about what each player really did), CR 508.1a and 506.3 (a creature that can't attack a player or
// their planeswalkers is not declared attacking them; other players stay open), CR 500.1 (until your next turn), CR 611.2a (a restriction reaches creatures that arrive later).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const ADVOKIST = 'SYNTHETIC Counter Advokist';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 14 }, () => 'Plains');

const advokist = singleFaceCard({
  name: ADVOKIST,
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Human', 'Advisor'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 1,
  oracleText:
    "At the beginning of your upkeep, each player may put two +1/+1 counters on a creature they control. If a player does, creatures that player controls can't attack you or planeswalkers you control until your next turn.",
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'upkeep', whose: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'playersMay',
            players: { kind: 'eachPlayer' },
            runsAs: 'chooser',
            effect: {
              kind: 'sequence',
              effects: [
                {
                  kind: 'chooseObjects',
                  id: 'm1',
                  filter: { types: ['creature'], controller: 'you' },
                  count: 1,
                  exactly: true,
                },
                {
                  kind: 'addCounters',
                  objects: { kind: 'chosen', id: 'm1' },
                  counter: '+1/+1',
                  count: 2,
                },
              ],
            },
          },
          {
            kind: 'creaturesCantAttackYou',
            creatures: { types: ['creature'] },
            duration: 'untilYourNextTurn',
            players: { kind: 'putCountersThisWay', counter: '+1/+1' },
            planeswalkers: true,
          },
        ],
      },
    },
  ],
});

/** Turn 1 is seat 0's; its upkeep comes again at turn `seats + 1`, with the trigger on the stack. */
function board(seats: 3 | 4, noCreatureSeat?: number): ScenarioGame {
  const b = scenario({ seats }).define(advokist);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...LIBRARY);
  b.seat(0).battlefield(ADVOKIST, { label: 'adv' }).battlefield(WALKER, { label: 'walker' });
  for (let seat = 1; seat < seats; seat += 1) {
    if (seat !== noCreatureSeat) b.seat(seat).battlefield(BEARS, { label: `b${seat}` });
  }
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  g.advanceTo('upkeep', { turn: seats + 1 });
  g.passAll();
  return g;
}

/** Seat 0 is the active player: their combat has no attackers, and the next seat's declare attackers decision is reached. */
function skipOwnCombat(g: ScenarioGame): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([]);
  g.advanceTo('declareAttackers', { turn: 'next', attack: false });
}

const counters = (g: ScenarioGame, label: string) =>
  g.state.objects[g.id(label)]?.counters['+1/+1'] ?? 0;

describe('"If a player does, creatures that player controls can\'t attack you or planeswalkers you control until your next turn"', () => {
  test('the card is valid', () => {
    expect(validateCard(advokist)).toEqual([]);
  });

  test('three seats: only the player who accepted is barred, from the controller and their planeswalker, not from the other player', () => {
    const g = board(3);
    g.act(0).decline();
    g.act(1).accept();
    g.act(2).decline();
    g.act(1).choosePermanents('b1');
    expect(counters(g, 'b1')).toBe(2);
    expect(counters(g, 'b2')).toBe(0);
    skipOwnCombat(g);
    g.expect.step('declareAttackers', { active: 1 });
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'b1', target: 'walker' }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 2 } }] });
    g.expect.invariants();
  });

  test('a player who declined is not barred (CR 608.2c)', () => {
    const g = board(3);
    g.act(0).decline();
    g.act(1).accept();
    g.act(2).decline();
    g.act(1).choosePermanents('b1');
    skipOwnCombat(g);
    g.act(1).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 2 });
    g.expect.legal(2, { declareAttackers: [{ attacker: 'b2', target: { player: 0 } }] });
    g.expect.legal(2, { declareAttackers: [{ attacker: 'b2', target: 'walker' }] });
  });

  test('four seats: every player who accepted is barred on their own turn, the others are not', () => {
    const g = board(4);
    g.act(0).decline();
    g.act(1).accept();
    g.act(2).decline();
    g.act(3).accept();
    g.act(1).choosePermanents('b1');
    g.act(3).choosePermanents('b3');
    skipOwnCombat(g);
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 3 } }] });
    g.act(1).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 2 });
    g.expect.legal(2, { declareAttackers: [{ attacker: 'b2', target: { player: 0 } }] });
    g.act(2).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 3 });
    g.expect.illegal(3, { declareAttackers: [{ attacker: 'b3', target: { player: 0 } }] });
    g.expect.illegal(3, { declareAttackers: [{ attacker: 'b3', target: 'walker' }] });
    g.expect.legal(3, { declareAttackers: [{ attacker: 'b3', target: { player: 1 } }] });
  });

  test('the controller may accept too: their own creatures are barred from attacking them, which changes nothing', () => {
    const g = board(3);
    g.act(0).accept();
    g.act(1).decline();
    g.act(2).decline();
    g.act(0).choosePermanents('adv');
    expect(counters(g, 'adv')).toBe(2);
    skipOwnCombat(g);
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
  });

  test('a player who said yes but had no creature to choose is not barred (CR 608.2c)', () => {
    const g = board(3, 2);
    g.act(0).decline();
    g.act(1).decline();
    g.act(2).accept();
    skipOwnCombat(g);
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
  });

  test('it ends as the next turn of the controller begins (CR 500.1)', () => {
    const g = board(3);
    g.act(0).decline();
    g.act(1).accept();
    g.act(2).decline();
    g.act(1).choosePermanents('b1');
    skipOwnCombat(g);
    g.act(1).declareAttackers([]);
    // Seat 0's next upkeep trigger asks again; decline, and the creature of seat 1 is free to attack seat 0 on the turn after.
    g.advanceTo('upkeep', { turn: 7 });
    g.passAll();
    g.act(0).decline();
    g.act(1).decline();
    g.act(2).decline();
    skipOwnCombat(g);
    g.expect.step('declareAttackers', { active: 1 });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
  });
});
