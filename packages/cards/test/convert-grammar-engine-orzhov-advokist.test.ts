// Orzhov Advokist: "At the beginning of your upkeep, each player may put two +1/+1 counters on a creature they control. If a player does, creatures that player controls can't attack you
// or planeswalkers you control until your next turn." Stored SYNTHETIC copy of the printed text through the grammar, played at three and four seats.
// Pins: CR 101.4 (each player answers in turn order), CR 608.2c ("if a player does" is about what was really done), CR 508.1a and 506.3 (can't attack a player or their planeswalkers;
// another player stays open), CR 500.1 (until your next turn). Rulings: a creature that arrives later is barred too; the bar stays if the creature with the counters leaves.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  "At the beginning of your upkeep, each player may put two +1/+1 counters on a creature they control. If a player does, creatures that player controls can't attack you or planeswalkers you control until your next turn.";
const ADVOKIST = parsed('SYNTHETIC Parsed Advokist', 'Creature — Human Advisor', TEXT, {
  manaCost: '{2}{W}',
  power: '1',
  toughness: '4',
});
const WALKER = parsed('SYNTHETIC Test Walker', 'Planeswalker — Test', '', {
  manaCost: '{2}',
  loyalty: '4',
});
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Plains');

/** Seat 0 has the Advokist and a planeswalker; every other seat a bear `b<seat>` (the seat `noCreatureSeat` none). The trigger of seat 0's second upkeep has resolved up to its questions. */
function board(seats: 3 | 4, noCreatureSeat?: number, extra = false): ScenarioGame {
  const b = scenario({ seats }).define(ADVOKIST).define(WALKER);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .battlefield(ADVOKIST.name, { label: 'adv' })
    .battlefield(WALKER.name, { label: 'walker' });
  for (let seat = 1; seat < seats; seat += 1) {
    if (seat !== noCreatureSeat) b.seat(seat).battlefield(BEARS, { label: `b${seat}` });
  }
  if (extra) b.seat(1).battlefield(BEARS, { label: 'extra' });
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  g.advanceTo('upkeep', { turn: seats + 1 });
  g.passAll();
  return g;
}

function skipOwnCombat(g: ScenarioGame): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([]);
  g.advanceTo('declareAttackers', { turn: 'next', attack: false });
}

const counters = (g: ScenarioGame, label: string) =>
  g.state.objects[g.id(label)]?.counters['+1/+1'] ?? 0;

describe('Orzhov Advokist (from the Oracle text)', () => {
  test('reads as the offer to each player and the bar for the players who did', () => {
    expect(validateCard(ADVOKIST)).toEqual([]);
    expect(JSON.stringify(ADVOKIST.faces[0]?.abilities)).toContain('putCountersThisWay');
  });

  test('three seats: the player who accepted is barred from the controller and their planeswalker, and only from them', () => {
    const g = board(3);
    g.act(0).decline();
    g.act(1).accept();
    g.act(2).decline();
    g.act(1).choosePermanents('b1');
    expect(counters(g, 'b1')).toBe(2);
    skipOwnCombat(g);
    g.expect.step('declareAttackers', { active: 1 });
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'b1', target: 'walker' }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 2 } }] });
    g.expect.invariants();
  });

  test('every creature the player controls is barred, not only the one that got the counters (ruling 2020-11-10)', () => {
    const g = board(3, undefined, true);
    g.act(0).decline();
    g.act(1).accept();
    g.act(2).decline();
    g.act(1).choosePermanents('b1');
    expect(counters(g, 'extra')).toBe(0);
    skipOwnCombat(g);
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'extra', target: { player: 0 } }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'extra', target: { player: 2 } }] });
  });

  test('a player who declined is not barred', () => {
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

  test('four seats: each player who accepted is barred on their own turn', () => {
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
    g.expect.legal(2, { declareAttackers: [{ attacker: 'b2', target: { player: 0 } }] });
    g.act(2).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 3 });
    g.expect.illegal(3, { declareAttackers: [{ attacker: 'b3', target: { player: 0 } }] });
    g.expect.illegal(3, { declareAttackers: [{ attacker: 'b3', target: 'walker' }] });
    g.expect.legal(3, { declareAttackers: [{ attacker: 'b3', target: { player: 1 } }] });
  });

  test('a player who accepted with no creature to choose is not barred', () => {
    const g = board(3, 2);
    g.act(0).decline();
    g.act(1).decline();
    g.act(2).accept();
    skipOwnCombat(g);
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
  });
});
